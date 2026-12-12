import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
    renderRosterUI, isValidMatchResult, resolveHalUrl,
    transferCaptain, handleTransferCaptain
} from './main.js';

describe('HATEOAS UI Contract Tests (ua.cdu.edu.fotius.fspm.valorant)', () => {
    beforeEach(() => {
        document.body.innerHTML = `
            <div id="auth-box"></div>
            <div id="user-select"></div>
            <div id="roster-header"></div>
            <div id="agents-grid"></div>
            <div id="hateoas-actions"></div>
        `;
    });

    it('GIVEN Roster response WITH _links.lock_in THEN renders Lock In button in DOM', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: { lock_in: { href: "/api/v1/rosters/r-101/lock", method: "POST" } }
        };
        renderRosterUI(mockRoster);
        const lockBtn = document.getElementById('lock-btn');
        expect(lockBtn).not.toBeNull();
        expect(lockBtn.textContent).toBe('LOCK IN ROSTER');
    });

    it("GIVEN null roster with reason 'unauthenticated' THEN shows Not Logged In prompt and pulses auth-box", () => {
        renderRosterUI(null, 'unauthenticated');
        const header = document.getElementById('roster-header');
        expect(header.textContent).toMatch(/Not Logged In/i);
        const gotoBtn = document.getElementById('goto-login-btn');
        expect(gotoBtn).not.toBeNull();
        expect(document.getElementById('auth-box').className).toMatch(/animate-pulse/);
    });

    it("GIVEN null roster with reason 'error' THEN clears any pulse and shows no login prompt", () => {
        renderRosterUI(null, 'error');
        const header = document.getElementById('roster-header');
        expect(header.innerHTML).toBe('');
        expect(document.getElementById('auth-box').className).not.toMatch(/animate-pulse/);
    });

    it('GIVEN authenticated roster THEN clears auth-box pulse left over from a prior prompt', () => {
        renderRosterUI(null, 'unauthenticated');
        expect(document.getElementById('auth-box').className).toMatch(/animate-pulse/);
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: {}
        };
        renderRosterUI(mockRoster);
        expect(document.getElementById('auth-box').className).not.toMatch(/animate-pulse/);
    });

    it('GIVEN ARCHIVED roster THEN renders UNARCHIVE ROSTER button', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "ARCHIVED", members: [],
            _links: { unarchive: { href: "/api/v1/rosters/r-101/unarchive", method: "POST" } }
        };
        renderRosterUI(mockRoster);
        const unarchiveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'UNARCHIVE ROSTER');
        expect(unarchiveBtn).not.toBeNull();
        expect(unarchiveBtn.className).toContain('bg-blue-600');
    });

    it('GIVEN DRAFT roster THEN does NOT render UNARCHIVE ROSTER button', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: {}
        };
        renderRosterUI(mockRoster);
        const unarchiveBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent === 'UNARCHIVE ROSTER');
        expect(unarchiveBtn).toBeUndefined();
    });

    it('GIVEN empty DRAFT roster (members: []) THEN renders 5 EMPTY slot placeholders', () => {
        const mockRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT", members: [],
            _links: { self: { href: "/api/v1/rosters/r-101", method: "GET" } }
        };
        renderRosterUI(mockRoster);
        const grid = document.getElementById('agents-grid');
        expect(grid.innerHTML).toContain('SLOT #1 EMPTY');
        expect(grid.innerHTML).toContain('SLOT #5 EMPTY');
    });

    it('GIVEN roster response with MISSING members field (malformed) THEN does not crash and renders empty slots', () => {
        const malformedRoster = {
            id: "r-101", mapName: "Ascent", status: "DRAFT",
            _links: { self: { href: "/api/v1/rosters/r-101", method: "GET" } }
        };
        expect(() => renderRosterUI(malformedRoster)).not.toThrow();
        expect(document.getElementById('agents-grid').innerHTML).toContain('SLOT #1 EMPTY');
    });
});

describe('Match submission result validation (no false success card)', () => {
    it('GIVEN a well-formed result THEN it is valid', () => {
        expect(isValidMatchResult({ matchId: 'm-1', deltaRR: 17, tierStatus: 'MAINTAINED' })).toBe(true);
    });

    it('GIVEN negative deltaRR THEN still valid', () => {
        expect(isValidMatchResult({ deltaRR: -12, tierStatus: 'DEMOTE' })).toBe(true);
    });

    it('GIVEN error body (no deltaRR/tierStatus) THEN invalid -> must NOT render green', () => {
        const errorBody = { _embedded: { errors: [{ message: 'Roster must be LOCKED' }] } };
        expect(isValidMatchResult(errorBody)).toBe(false);
    });

    it('GIVEN deltaRR missing or non-numeric THEN invalid', () => {
        expect(isValidMatchResult({ tierStatus: 'MAINTAINED' })).toBe(false);
        expect(isValidMatchResult({ deltaRR: 'not-a-number', tierStatus: 'MAINTAINED' })).toBe(false);
        expect(isValidMatchResult({ deltaRR: NaN, tierStatus: 'MAINTAINED' })).toBe(false);
    });

    it('GIVEN null/undefined body THEN invalid', () => {
        expect(isValidMatchResult(null)).toBe(false);
        expect(isValidMatchResult(undefined)).toBe(false);
        expect(isValidMatchResult({})).toBe(false);
    });
});

describe('resolveHalUrl (follow links, never rebuild routes)', () => {
    it('GIVEN an absolute cross-service href THEN used verbatim (frontend need not know the host)', () => {
        expect(resolveHalUrl('http://analytics.internal/api/v1/matches/submit'))
            .toBe('http://analytics.internal/api/v1/matches/submit');
        expect(resolveHalUrl('https://svc.gcp.example/submit'))
            .toBe('https://svc.gcp.example/submit');
    });

    it('GIVEN a service-relative href THEN prefixed with the roster service base', () => {
        const out = resolveHalUrl('/api/v1/rosters/r-101/lock');
        expect(out.endsWith('/api/v1/rosters/r-101/lock')).toBe(true);
        expect(out).not.toBe('/api/v1/rosters/r-101/lock'); // something was prefixed
    });
});

describe('Transfer captain (HATEOAS + API error handling)', () => {
    const LINK = { href: '/api/v1/rosters/r-101/captain', method: 'PUT' };
    const makeRoster = (links) => ({
        id: 'r-101', captainId: 'p-001', mapName: 'Ascent', status: 'DRAFT',
        members: [
            { slot: 1, playerId: 'p-001', playerTag: 'ProGamer#EUW', agentKey: 'jett', roleType: 'CAPTAIN' },
            { slot: 2, playerId: 'p-002', playerTag: 'Second#EUW', agentKey: 'sage', roleType: 'PLAYER' }
        ],
        _links: links
    });
    const fakeResponse = (status, body) => ({
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
        text: async () => JSON.stringify(body)
    });

    beforeEach(() => {
        document.body.innerHTML = `
            <div id="auth-box"></div>
            <div id="roster-header"></div>
            <div id="agents-grid"></div>
            <div id="hateoas-actions"></div>
            <div id="match-result-card"></div>
        `;
        localStorage.clear();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        localStorage.clear();
    });

    it('GIVEN roster WITH _links.transfer_captain THEN renders button and lists only non-captain players', () => {
        renderRosterUI(makeRoster({ transfer_captain: LINK }));
        expect(document.getElementById('transfer-captain-btn')).not.toBeNull();
        const options = Array.from(document.querySelectorAll('#transfer-captain-select option')).map(o => o.value);
        expect(options).toEqual(['p-002']);
    });

    it('GIVEN roster WITHOUT _links.transfer_captain THEN does NOT render transfer button', () => {
        renderRosterUI(makeRoster({ self: { href: '/api/v1/rosters/r-101', method: 'GET' } }));
        expect(document.getElementById('transfer-captain-btn')).toBeNull();
    });

    it('GIVEN 200 OK THEN sends PUT with X-Player-Id and newCaptainId and reports success', async () => {
        const fetchMock = vi.fn().mockResolvedValue(fakeResponse(200, {}));
        vi.stubGlobal('fetch', fetchMock);

        const result = await transferCaptain(LINK, 'p-002');

        expect(result.ok).toBe(true);
        const [url, options] = fetchMock.mock.calls[0];
        expect(url.endsWith('/api/v1/rosters/r-101/captain')).toBe(true);
        expect(options.method).toBe('PUT');
        expect(options.headers['X-Player-Id']).toBe('p-001');
        expect(JSON.parse(options.body)).toEqual({ newCaptainId: 'p-002' });
    });

    it.each([
        [400, 'INVALID_PLAYER', 'Player is not a member of this roster'],
        [403, 'FORBIDDEN_NOT_CAPTAIN', 'Only the captain can transfer'],
        [409, 'ROSTER_NOT_DRAFT', 'Roster is locked']
    ])('GIVEN API error %i THEN returns ok=false with status and server message', async (status, code, message) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(fakeResponse(status, { code, message })));

        const result = await transferCaptain(LINK, 'p-002');

        expect(result.ok).toBe(false);
        expect(result.status).toBe(status);
        expect(result.message).toContain(message);
    });

    it('GIVEN network failure THEN returns ok=false without throwing', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
        const result = await transferCaptain(LINK, 'p-002');
        expect(result.ok).toBe(false);
        expect(result.message).toContain('offline');
    });

    it('GIVEN successful transfer THEN Re-GETs roster and the transfer button disappears (new _links)', async () => {
        localStorage.setItem('jwt_token', 'jwt-test');
        const afterTransfer = makeRoster({ self: { href: '/api/v1/rosters/r-101', method: 'GET' } });
        afterTransfer.captainId = 'p-002';
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(fakeResponse(200, {}))          // PUT /captain
            .mockResolvedValueOnce(fakeResponse(200, afterTransfer)); // GET /rosters/r-101
        vi.stubGlobal('fetch', fetchMock);

        renderRosterUI(makeRoster({ transfer_captain: LINK }));
        expect(document.getElementById('transfer-captain-btn')).not.toBeNull();

        const result = await handleTransferCaptain(LINK, 'p-002');

        expect(result.ok).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(fetchMock.mock.calls[1][0].endsWith('/api/v1/rosters/r-101')).toBe(true);
        expect(document.getElementById('transfer-captain-btn')).toBeNull();
    });

    it('GIVEN 403 on transfer THEN shows error card and does NOT Re-GET', async () => {
        const fetchMock = vi.fn().mockResolvedValue(fakeResponse(403, { code: 'FORBIDDEN_NOT_CAPTAIN', message: 'Not captain' }));
        vi.stubGlobal('fetch', fetchMock);

        const result = await handleTransferCaptain(LINK, 'p-002');

        expect(result.ok).toBe(false);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(document.getElementById('match-result-card').textContent).toContain('Transfer Failed');
    });
});