package ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model;

import java.util.UUID;

public record Match(
        String id,
        String rosterId,
        String mapName,
        MatchResult result,
        int roundMargin,
        String playerId,
        PlayerStats stats,
        RatingChange rating) {

    public static Match from(MatchSubmission submission, RatingChange rating) {
        return new Match(
            UUID.randomUUID().toString(),
            submission.rosterId(),
            submission.mapName(),
            MatchResult.of(submission.isWin()),
            submission.roundMargin(),
            submission.playerId(),
            submission.stats(),
            rating
        );
    }
}