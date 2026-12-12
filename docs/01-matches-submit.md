# Діаграма діяльності: POST /api/v1/matches/submit

![Activity diagram](01-matches-submit.png)

## Код діаграми (PlantUML)

```plantuml
@startuml
title POST /api/v1/matches/submit
skinparam defaultFontName Arial
skinparam ActivityFontSize 12

|Frontend SPA (Client)|
start
:POST /api/v1/matches/submit\nAuthorization: Bearer <JWT>;

|match-analytics-service|
if (Є Bearer-токен?) is (ні) then
  :401 Unauthorized;
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif

|roster-service|
:GET /api/v1/rosters/{id};

|match-analytics-service|
if (roster-service\nвідповів 404?) is (так) then
  :400 Bad Request\n(Roster not found);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif
if (Інша помилка\nвиклику roster-service?) is (так) then
  :400 Bad Request\n(Could not verify roster status);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif
if (status = ARCHIVED?) is (так) then
  :409 Conflict\n(Match already submitted);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif
if (status != LOCKED\n(DRAFT)?) is (так) then
  :400 Bad Request\n(Roster must be LOCKED);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif

|rank-calculator-service|
:POST /internal/v1/calculate-rating;

|match-analytics-service|
:deltaRR, tierStatus;
:Згенерувати matchId;

|roster-service|
:POST /api/v1/rosters/{id}/archive;

|match-analytics-service|
if (Архівація: 409?) is (так) then
  :409 Conflict;
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif
if (Архівація: інша помилка?) is (так) then
  :400 Bad Request\n(Failed to archive roster);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif

|analytics_db|
:BEGIN TRANSACTION\nINSERT matches\nINSERT match_players;

|match-analytics-service|
if (Збій збереження в БД?) is (так) then
  |roster-service|
  :POST /api/v1/rosters/{id}/unarchive\n(компенсація);
  |match-analytics-service|
  :500 Internal Server Error\n(Failed to persist match);
  |Frontend SPA (Client)|
  :Показати помилку;
  stop
endif

:200 OK {matchId, deltaRR, tierStatus};
|Frontend SPA (Client)|
:Показати результат матчу;
stop
@enduml
```