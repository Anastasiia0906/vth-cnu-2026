package ua.cdu.edu.fotius.fspm.valorant.analytics.application;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.micronaut.http.client.exceptions.HttpClientResponseException;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.exception.DomainException;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.Match;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.MatchHistoryEntry;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.MatchSubmission;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.RatingChange;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.repository.MatchRepository;
import ua.cdu.edu.fotius.fspm.valorant.analytics.infrastructure.client.RankCalculatorClient;
import ua.cdu.edu.fotius.fspm.valorant.analytics.infrastructure.client.RosterServiceClient;

@Singleton
public class MatchApplicationService {

    private static final Logger log = LoggerFactory.getLogger(MatchApplicationService.class);

    private final MatchRepository matchRepository;
    private final RankCalculatorClient rankClient;
    private final RosterServiceClient rosterClient;

    @Inject
    public MatchApplicationService(MatchRepository matchRepository,
                                   RankCalculatorClient rankClient,
                                   RosterServiceClient rosterClient) {
        this.matchRepository = matchRepository;
        this.rankClient = rankClient;
        this.rosterClient = rosterClient;
    }

    public Match submitMatch(MatchSubmission submission, String token) {
        String rosterId = submission.rosterId();

        // 1. Check roster status (fail-fast)
        ensureRosterIsLocked(rosterId, token);

        // 2. Calculate rating
        var rankRes = rankClient.calculateRating(new RankCalculatorClient.RankCalculationRequest(
            submission.isWin(), submission.roundMargin(),
            submission.stats().kills(), submission.stats().deaths(), submission.stats().assists(),
            submission.stats().combatScore(), submission.isAfk()
        ));
        log.info("submitMatch - rank calc: deltaRR={}, tierStatus={}", rankRes.deltaRR(), rankRes.tierStatus());

        Match match = Match.from(submission, new RatingChange(rankRes.deltaRR(), rankRes.tierStatus()));

        // 3. Archive roster FIRST (outside DB transaction)
        archiveRoster(rosterId, token);

        // 4. Persist match; compensate (unarchive) if saving fails
        try {
            matchRepository.save(match);
        } catch (Exception e) {
            try {
                rosterClient.unarchiveRoster(rosterId, token);
                log.info("submitMatch - compensated: roster {} unarchived", rosterId);
            } catch (Exception ignored) {
                log.warn("submitMatch - compensation failed for roster {}: {}", rosterId, ignored.getMessage());
            }
            throw new DomainException("MATCH_PERSISTENCE_FAILED", "Failed to persist match: " + e.getMessage());
        }

        log.info("submitMatch - match recorded: matchId={}", match.id());
        return match;
    }

    public List<MatchHistoryEntry> getHistory(String playerId) {
        return matchRepository.findHistoryByPlayerId(playerId);
    }

    private void ensureRosterIsLocked(String rosterId, String token) {
        try {
            var roster = rosterClient.getRoster(rosterId, token);
            if ("ARCHIVED".equals(roster.status())) {
                log.warn("roster {} is ARCHIVED (already submitted), rejecting", rosterId);
                throw new DomainException("MATCH_ALREADY_SUBMITTED",
                    "Match already submitted for roster " + rosterId);
            }
            if (!"LOCKED".equals(roster.status())) {
                log.warn("roster {} is {} (not LOCKED), rejecting", rosterId, roster.status());
                throw new DomainException("ROSTER_NOT_LOCKED",
                    "Roster must be LOCKED before match submission (current status: " + roster.status() + ")");
            }
        } catch (DomainException e) {
            throw e;
        } catch (HttpClientResponseException e) {
            if (e.getStatus().getCode() == 404) {
                throw new DomainException("ROSTER_NOT_FOUND", "Roster not found for roster " + rosterId);
            }
            throw new DomainException("ROSTER_CHECK_FAILED",
                "Could not verify roster status for roster " + rosterId + ": " + e.getMessage());
        } catch (Exception e) {
            throw new DomainException("ROSTER_CHECK_FAILED",
                "Could not verify roster status for roster " + rosterId + ": " + e.getMessage());
        }
    }

    private void archiveRoster(String rosterId, String token) {
        try {
            rosterClient.archiveRoster(rosterId, token);
            log.info("roster {} archived", rosterId);
        } catch (HttpClientResponseException e) {
            if (e.getStatus().getCode() == 409) {
                log.warn("roster {} already archived (409), client inconsistent", rosterId);
                throw new DomainException("MATCH_ALREADY_SUBMITTED",
                    "Match already submitted for roster " + rosterId);
            }
            log.warn("failed to archive roster {}: {}", rosterId, e.getMessage());
            throw new DomainException("ROSTER_ARCHIVE_FAILED",
                "Failed to archive roster " + rosterId + ": " + e.getMessage());
        } catch (Exception e) {
            log.warn("failed to archive roster {}: {}", rosterId, e.getMessage());
            throw new DomainException("ROSTER_ARCHIVE_FAILED",
                "Failed to archive roster " + rosterId + ": " + e.getMessage());
        }
    }
}