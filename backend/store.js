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

// Returns false if the player doesn't own that pokemon.
// The cached species stays, so catching it again skips PokeAPI.
export const removePokemon = async (id, playerId = DEFAULT_PLAYER_ID) => {
    const { rowCount } = await query(
        'DELETE FROM owned_pokemon WHERE player_id = $1 AND pokemon_id = $2',
        [playerId, id]
    );
    return rowCount === 1;
};
