import { query, transaction } from './db.js';

// Until there are player accounts, every request uses this player's pokedex.
// Both players are seeded by init.sql.
export const DEFAULT_PLAYER_ID = '00000000-0000-0000-0000-000000000001';
export const COMPUTER_PLAYER_ID = '00000000-0000-0000-0000-000000000002';

// Returns the ids that have no row in the players table.
export const findMissingPlayers = async (ids) => {
    const { rows } = await query('SELECT id FROM players WHERE id = ANY($1::uuid[])', [ids]);
    const found = new Set(rows.map((r) => r.id));
    return ids.filter((id) => !found.has(id));
};

const pokeApiUrl = 'https://pokeapi.co/api/v2';

// Only names are stored; urls are rebuilt so callers keep getting { name, url }.
// PokeAPI accepts names in place of ids.
const named = (kind) => (name) => ({ name, url: `${pokeApiUrl}/${kind}/${name}/` });

const toSpecies = (row) => ({
    id: row.id,
    name: row.name,
    imageUrl: row.image_url,
    stats: row.stats,
    types: row.types.map(named('type')),
    moves: row.moves.map(named('move')),
});

const toOwnedPokemon = (row) => ({
    ...toSpecies(row),
    learnedMoves: row.learned_moves.map(named('move')),
});

const ownedSelect = `
    SELECT p.*, o.learned_moves
    FROM owned_pokemon o
    JOIN pokemon p ON p.id = o.pokemon_id
    WHERE o.player_id = $1`;

// The player's pokedex, oldest catch first.
export const getAllPokemon = async (playerId = DEFAULT_PLAYER_ID) =>
    (await query(`${ownedSelect} ORDER BY o.caught_at, p.id`, [playerId])).rows.map(toOwnedPokemon);

export const findPokemonById = async (id, playerId = DEFAULT_PLAYER_ID) => {
    const { rows } = await query(`${ownedSelect} AND p.id = $2`, [playerId, id]);
    return rows[0] ? toOwnedPokemon(rows[0]) : undefined;
};

// The player's pokemon whose name contains `text`, ignoring case. Oldest catch first.
export const searchPokemon = async (text, playerId = DEFAULT_PLAYER_ID) => {
    const pattern = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const { rows } = await query(`${ownedSelect} AND p.name ILIKE $2 ORDER BY o.caught_at, p.id`, [playerId, pattern]);
    return rows.map(toOwnedPokemon);
};

export const findPokemonByName = async (name, playerId = DEFAULT_PLAYER_ID) => {
    const { rows } = await query(`${ownedSelect} AND lower(p.name) = lower($2)`, [playerId, name]);
    return rows[0] ? toOwnedPokemon(rows[0]) : undefined;
};

// Species data saved from an earlier PokeAPI fetch, whoever caught it.
export const findCachedPokemon = async (id) => {
    const { rows } = await query('SELECT * FROM pokemon WHERE id = $1', [id]);
    return rows[0] ? toSpecies(rows[0]) : undefined;
};

const insertSpecies = (client, pokemon) =>
    client.query(
        `INSERT INTO pokemon (id, name, image_url, stats, types, moves)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [
            pokemon.id,
            pokemon.name,
            pokemon.imageUrl,
            pokemon.stats,
            pokemon.types.map((t) => t.name),
            pokemon.moves.map((m) => m.name),
        ]
    );

// Saves species data fetched from PokeAPI so it's only fetched once.
export const cachePokemon = (pokemon) => insertSpecies({ query }, pokemon);

// Caches the species if it's new, then adds it to the player's pokedex.
// Returns false if the player already owns it. The unique constraint makes this
// safe when two requests add the same pokemon at once.
export const addPokemon = (pokemon, playerId = DEFAULT_PLAYER_ID) =>
    transaction(async (client) => {
        await insertSpecies(client, pokemon);
        const { rowCount } = await client.query(
            `INSERT INTO owned_pokemon (player_id, pokemon_id, learned_moves)
             VALUES ($1, $2, $3)
             ON CONFLICT (player_id, pokemon_id) DO NOTHING`,
            [playerId, pokemon.id, (pokemon.learnedMoves ?? []).map((m) => m.name)]
        );
        return rowCount === 1;
    });

// Returns false if the player doesn't own that pokemon. It also leaves their team.
// The cached species stays, so catching it again skips PokeAPI.
export const removePokemon = (id, playerId = DEFAULT_PLAYER_ID) =>
    transaction(async (client) => {
        const { rowCount } = await client.query(
            'DELETE FROM owned_pokemon WHERE player_id = $1 AND pokemon_id = $2',
            [playerId, id]
        );
        await client.query('UPDATE players SET team = array_remove(team, $2::int) WHERE id = $1', [playerId, id]);
        return rowCount === 1;
    });

// Teams

export const MAX_TEAM_SIZE = 6;

// The player's saved team as pokedex entries, leader first.
export const getTeam = async (playerId) => {
    const { rows } = await query(
        `${ownedSelect} AND p.id = ANY((SELECT team FROM players WHERE id = $1)::int[])`,
        [playerId]
    );
    const player = await findPlayer(playerId);
    const byId = new Map(rows.map((row) => [row.id, toOwnedPokemon(row)]));
    return (player?.team ?? []).map((id) => byId.get(id)).filter(Boolean);
};

// Adds a pokemon the player owns to the end of their team. The checks are repeated
// in the update, so two requests at once can't overfill the team.
// Returns 'added', 'not-owned', 'already-on-team' or 'full'.
export const addToTeam = async (playerId, pokemonId) => {
    const player = await findPlayer(playerId);
    if (!(await findPokemonById(pokemonId, playerId))) return 'not-owned';
    if (player.team.includes(pokemonId)) return 'already-on-team';
    if (player.team.length >= MAX_TEAM_SIZE) return 'full';
    const { rowCount } = await query(
        `UPDATE players SET team = array_append(team, $2::int)
         WHERE id = $1 AND NOT ($2::int = ANY(team)) AND cardinality(team) < $3`,
        [playerId, pokemonId, MAX_TEAM_SIZE]
    );
    return rowCount === 1 ? 'added' : 'full';
};

// Returns false if the pokemon wasn't on the team.
export const removeFromTeam = async (playerId, pokemonId) => {
    const { rowCount } = await query(
        'UPDATE players SET team = array_remove(team, $2::int) WHERE id = $1 AND $2::int = ANY(team)',
        [playerId, pokemonId]
    );
    return rowCount === 1;
};

// Players

const toPlayer = (row) => ({ id: row.id, name: row.name, team: row.team ?? [], createdAt: row.created_at.toISOString() });

// The id is generated by Postgres.
export const createPlayer = async (name) => {
    const { rows } = await query('INSERT INTO players (name) VALUES ($1) RETURNING *', [name]);
    return toPlayer(rows[0]);
};

// Names are unique ignoring case, so a name can sign a player in.
export const findPlayerByName = async (name) => {
    const { rows } = await query('SELECT * FROM players WHERE lower(name) = lower($1) ORDER BY created_at LIMIT 1', [name]);
    return rows[0] ? toPlayer(rows[0]) : undefined;
};

export const findPlayer = async (id) => {
    const { rows } = await query('SELECT * FROM players WHERE id = $1', [id]);
    return rows[0] ? toPlayer(rows[0]) : undefined;
};

// Returns undefined if there's no such player.
export const renamePlayer = async (id, name) => {
    const { rows } = await query('UPDATE players SET name = $2 WHERE id = $1 RETURNING *', [id, name]);
    return rows[0] ? toPlayer(rows[0]) : undefined;
};

// Deletes the player, their pokedex (by cascade) and every battle they were in,
// since a battle can't be played or replayed with one side missing.
// Returns the ids of the deleted battles, or undefined if there's no such player.
export const deletePlayer = (id) =>
    transaction(async (client) => {
        const battles = await client.query('DELETE FROM battles WHERE players ? $1 RETURNING id', [id]);
        const { rowCount } = await client.query('DELETE FROM players WHERE id = $1', [id]);
        if (rowCount === 0) return undefined;
        return battles.rows.map((r) => r.id);
    });
