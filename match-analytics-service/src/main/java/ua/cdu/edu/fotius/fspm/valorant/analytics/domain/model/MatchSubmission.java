package ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model;

import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.exception.DomainException;

public record MatchSubmission(
        String rosterId,
        String playerId,
        String mapName,
        boolean isWin,
        int roundMargin,
        PlayerStats stats,
        boolean isAfk) {

    public MatchSubmission {
        if (rosterId == null || rosterId.isBlank()) {
            throw new DomainException("INVALID_ROSTER_ID", "rosterId is required");
        }
        if (playerId == null || playerId.isBlank()) {
            throw new DomainException("INVALID_PLAYER_ID", "playerId is required");
        }
        if (mapName == null || mapName.isBlank()) {
            throw new DomainException("INVALID_MAP_NAME", "mapName is required");
        }
    }
}