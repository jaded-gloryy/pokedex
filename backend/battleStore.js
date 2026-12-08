import { query } from './db.js';
import { isUuid } from './controllers/validation.js';

// Battles are saved to the database after every change. Ones in play are also
// kept in memory, so a turn doesn't have to reload the battle first.
const battles = new Map();
const queues = new Map();

const toBattle = (row) => ({
    id: row.id,
    status: row.status,
    turn: row.turn,
    players: row.players,
    pendingActions: row.pending_actions,
    winnerId: row.winner_id,
    endReason: row.end_reason,
    log: row.log,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
});

const writeBattle = (battle) =>
    query(
        `INSERT INTO battles (id, status, turn, players, pending_actions, winner_id, end_reason, log, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
             status = EXCLUDED.status,
             turn = EXCLUDED.turn,
             players = EXCLUDED.players,
             pending_actions = EXCLUDED.pending_actions,
             winner_id = EXCLUDED.winner_id,
             end_reason = EXCLUDED.end_reason,
             log = EXCLUDED.log,
             updated_at = EXCLUDED.updated_at`,
        [
            battle.id,
            battle.status,
            battle.turn,
            JSON.stringify(battle.players),
            JSON.stringify(battle.pendingActions),
            battle.winnerId,
            battle.endReason,
            JSON.stringify(battle.log),
            battle.createdAt,
            battle.updatedAt,
        ]
    );

// Loads from the database when the battle isn't in memory (e.g. after a restart).
export const getBattle = async (id) => {
    if (battles.has(id)) return battles.get(id);
    // Battle ids are UUIDs; Postgres rejects anything else instead of finding nothing
    if (!isUuid(id)) return undefined;

    const { rows } = await query('SELECT * FROM battles WHERE id = $1', [id]);
    if (!rows[0]) return undefined;
    // Another request may have loaded it while we waited
    if (!battles.has(id)) battles.set(id, toBattle(rows[0]));
    return battles.get(id);
};

export const saveBattle = async (battle) => {
    await writeBattle(battle);
    battles.set(battle.id, battle);
};

// Runs changes to one battle one at a time, so two players acting
// together can't overwrite each other's pending actions.
// The battle is saved after each change.
export const updateBattle = (id, change) => {
    const previous = queues.get(id) ?? Promise.resolve();
    const run = previous.then(async () => {
        const battle = await getBattle(id);
        const result = await change(battle);
        await writeBattle(battle);
        return result;
    });
    queues.set(id, run.catch(() => {}));
    return run;
};

// Used by the tests to start each run with no battles in memory.
export const clearBattles = () => {
    battles.clear();
    queues.clear();
};

// Forgets battles that were deleted from the database, e.g. with their player.
export const forgetBattles = (ids) => {
    for (const id of ids) {
        battles.delete(id);
        queues.delete(id);
    }
};
