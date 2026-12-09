import { isValidName, isValidPokemonId, isValidMoveId } from "./validation.js";
import {
    DEFAULT_LEVEL,
    MAX_MOVES,
    STARTER_LEVEL,
    clampLevel,
    isValidLevel,
    learnableMoves,
    levelUpMovesFromApi,
    startingMoves,
} from "../leveling.js";
import {
    getAllPokemon,
    findPokemonById,
    findPokemonByName,
    findCachedPokemon,
    cachePokemon,
    addPokemon,
    removePokemon,
    searchPokemon,
    refreshCachedPokemon,
    setLearnedMoves,
    getTeam,
    DEFAULT_PLAYER_ID,
} from "../store.js";

// Whose pokedex a request is about: the player in /players/:playerId/pokemon,
// or the default player for the older /pokemon routes.
const ownerOf = (req) => req.params.playerId ?? DEFAULT_PLAYER_ID;

const pokeBaseUrl = 'https://pokeapi.co/api/v2/pokemon/';

const pokemonData = {
    id: Number,
    name: String,
    imageUrl: String,
    types: Array,
    stats: {},
    moves: Array
}


const searchByName = async ( name, playerId ) => {
    if (isValidName(name)){
        const matchingPokemon = await findPokemonByName(name, playerId);
        return matchingPokemon ? matchingPokemon : null;
    }
    return;
}

// function to fetch pokemon data from the pokeapi
export const fetchPokemonDataExternal = async (id) => {
    try {
        const response = await fetch(`${pokeBaseUrl}${id}`);

        if (response.ok) {
            const data = await response.json();
            const pokemonData = {
                id: data.id,
                name: data.name,
                imageUrl: data.sprites.front_default,
                stats: {
                    hp: data.stats.find(stat => stat.stat.name === 'hp').base_stat,
                    attack: data.stats.find(stat => stat.stat.name === 'attack').base_stat,
                    defense: data.stats.find(stat => stat.stat.name === 'defense').base_stat,
                    specialAttack: data.stats.find(stat => stat.stat.name === 'special-attack').base_stat,
                    specialDefense: data.stats.find(stat => stat.stat.name === 'special-defense').base_stat,
                    speed: data.stats.find(stat => stat.stat.name === 'speed').base_stat
                },
                types: data.types.map((t) => {
                    return { 'name': t.type.name, 'url': t.type.url }
                }),
                moves: data.moves.map((m) => {
                    return { 'name': m.move.name, 'url': m.move.url }
                }),
                levelUpMoves: levelUpMovesFromApi(data.moves),
                baseExperience: data.base_experience ?? null,
                growthRate: await fetchGrowthRate(data.species?.url),
            }
            return pokemonData;

        }
    } catch (error) {
        console.error('Error fetching Pokemon data:', error);
    }
}


// How fast the species levels up lives on its PokeAPI species, not the pokemon.
// Missing (e.g. PokeAPI is down) means the default curve.
const fetchGrowthRate = async (speciesUrl) => {
    if (!speciesUrl) return null;
    try {
        const response = await fetch(speciesUrl);
        if (!response.ok) return null;
        return (await response.json()).growth_rate?.name ?? null;
    } catch {
        return null;
    }
};

const withMoves = (species, level) => ({
    ...species,
    level,
    learnedMoves: startingMoves(species, level).map((name) => ({ name, url: `https://pokeapi.co/api/v2/move/${name}/` })),
});

// Species data from the cache, falling back to PokeAPI (and caching the result), set up
// as a new catch at `level`: it knows its 4 most recent level-up moves.
// Rows cached before levels existed are fetched again once to get their level-up moves.
export const getSpecies = async (id, level = DEFAULT_LEVEL) => {
    const cached = await findCachedPokemon(id);
    if (cached && cached.levelUpMoves) return withMoves(cached, level);
    const fetched = await fetchPokemonDataExternal(id);
    if (!fetched) return cached ? withMoves(cached, level) : undefined;
    await (cached ? refreshCachedPokemon(fetched) : cachePokemon(fetched));
    return withMoves(fetched, level);
};

// The level a wild pokemon shows up at: around the player's team, so encounters keep up
// with them. A trainer with no team meets pokemon at their starter's level.
export const wildLevel = async (playerId) => {
    const team = await getTeam(playerId);
    const pokedex = team.length ? team : await getAllPokemon(playerId);
    if (pokedex.length === 0) return STARTER_LEVEL;
    const average = pokedex.reduce((sum, p) => sum + p.level, 0) / pokedex.length;
    // -3 to +1 levels around the average
    return clampLevel(Math.max(2, average - 3 + Math.floor(Math.random() * 5)));
};


export const getPokemon = async (req, res) => {
    // if theres a name in the query call searchbyname
    const { name, search } = req.query
    const owner = ownerOf(req)

    // ?search= matches part of a name and always returns a list
    if (typeof search === 'string') {
        res.status(200).send(await searchPokemon(search.trim(), owner))
        return;
    }

    if (name) {
        const foundPokemon = await getPokemonByName(name, owner)
        if (foundPokemon){
            res.status(200).send(foundPokemon)
            return;
        }
        res.status(404).send({error: 'Pokemon not found'})
        return;
    }
    // else return the whole pokedex
    res.status(200).send(await getAllPokemon(owner))
}

const getPokemonByName = async (name, playerId) => {
    const foundPokemon = await searchByName(name, playerId);
    return foundPokemon
};

// get pokemon by id
export const getPokemonById = async (req, res) => {
    const id = req.params.id;

    if (!isValidPokemonId(id)) {
        console.log('not valid.....')
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }

    const foundPokemon = await findPokemonById(id, ownerOf(req))
    if (!foundPokemon) {
        res.status(404).send({ error: 'Pokemon not found in your pokedex.' });
        return;
    }
    res.status(200).send(foundPokemon)
};


export const addPokemonToPokedex = async (req, res) => {
    // Express 5 leaves req.body undefined when no JSON body is sent
    const id = req.body?.id;
    // Leaving the level out keeps the level every pokemon had before levels existed
    const level = req.body?.level ?? DEFAULT_LEVEL;

    if (!isValidPokemonId(id)) {
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }
    if (!isValidLevel(level)) {
        res.status(400).send({ error: 'level must be a whole number from 1 to 100.' });
        return;
    }

    const alreadyExists = { error: 'Pokemon already exists in your collection.' };

    const owner = ownerOf(req);

    // Check before calling PokeAPI so duplicates fail fast
    if (await findPokemonById(id, owner)) {
        res.status(400).send(alreadyExists);
        return;
    }

    const pokemonData = await getSpecies(id, level);
    if (!pokemonData) {
        res.status(404).send({ error: 'Pokemon not found in the external API.' });
        return;
    }

    // addPokemon checks again, in case another request saved it while we fetched
    if (!(await addPokemon(pokemonData, owner))) {
        res.status(400).send(alreadyExists);
        return;
    }
    res.status(201).send(await findPokemonById(id, owner));
};

// Ids a random encounter can pick from. Matches the range isValidPokemonId accepts.
const encounterIds = Array.from({ length: 150 }, (_, i) => i + 1);

// POST /pokemon/encounter
// Meets a random pokemon that isn't in the pokedex yet and adds it.
// Picks a random species that isn't in the pokedex yet and fetches it (cached after the
// first fetch). Sends the error and returns undefined if there's nothing to pick or PokeAPI fails.
const findWildPokemon = async (req, res) => {
    const caught = new Set((await getAllPokemon(ownerOf(req))).map((p) => Number(p.id)));
    const unseen = encounterIds.filter((id) => !caught.has(id));
    if (unseen.length === 0) {
        res.status(409).send({ error: 'You have caught every Pokemon already.' });
        return;
    }

    const id = unseen[Math.floor(Math.random() * unseen.length)];
    const pokemonData = await getSpecies(id, await wildLevel(ownerOf(req)));
    if (!pokemonData) {
        res.status(502).send({ error: 'Could not fetch a Pokemon from the external API. Try again.' });
        return;
    }
    return pokemonData;
};

// GET /pokemon/wild
// A random pokemon the player hasn't caught, without catching it, with the level it was met at.
// Catch it with POST /pokemon { id, level }.
export const getWildPokemon = async (req, res) => {
    try {
        const pokemonData = await findWildPokemon(req, res);
        if (!pokemonData) return;
        const { learnedMoves, ...species } = pokemonData;
        res.status(200).send(species);
    } catch (error) {
        console.error('Error finding a wild Pokemon:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
};

export const encounterPokemon = async (req, res) => {
    const pokemonData = await findWildPokemon(req, res);
    if (!pokemonData) return;

    // Another request may have caught the same one while we fetched
    const owner = ownerOf(req);
    if (!(await addPokemon(pokemonData, owner))) {
        res.status(409).send({ error: `${pokemonData.name} was just added to your pokedex. Try again.` });
        return;
    }
    res.status(201).send(await findPokemonById(pokemonData.id, owner));
};

export const removePokemonFromPokedex = async (req, res) => {
    const id = req.params.id;

    if (!isValidPokemonId(id)) {
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }

    // try to delete the id. if you cant, return a message saying you haven't encountered that pokemon
    if (await removePokemon(id, ownerOf(req))) {
        res.status(200).send({ message: 'Pokemon deleted successfully.' });
    } else {
        res.status(404).send({ error: 'You have not encountered that Pokemon. Cannot delete.' });
    }
};

// Learning and forgetting moves. A pokemon learns level-up moves it has reached (see
// learnableMoves in leveling.js) and knows 1 to 4 moves.

const ownedOrError = async (req, res) => {
    const id = req.params.id;
    if (!isValidPokemonId(id)) {
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }
    const pokemon = await findPokemonById(id, ownerOf(req));
    if (!pokemon) {
        res.status(404).send({ error: 'Pokemon not found in your pokedex.' });
        return;
    }
    return pokemon;
};

const knownNames = (pokemon) => pokemon.learnedMoves.map((m) => m.name);

// POST /pokemon/:id/moves body = { learn, forget? }
// forget is needed once the pokemon knows 4 moves, and names the move it gives up.
export const learnMove = async (req, res) => {
    try {
        const { learn, forget } = req.body ?? {};
        if (!isValidMoveId(learn) || (forget !== undefined && !isValidMoveId(forget))) {
            res.status(400).send({ error: 'learn (and forget, if given) must be move names, e.g. ember.' });
            return;
        }
        const pokemon = await ownedOrError(req, res);
        if (!pokemon) return;

        const known = knownNames(pokemon);
        if (known.includes(learn)) {
            res.status(409).send({ error: `${pokemon.name} already knows ${learn}.` });
            return;
        }
        if (!learnableMoves(pokemon).some((m) => m.name === learn)) {
            const later = (pokemon.levelUpMoves ?? []).find((m) => m.name === learn);
            res.status(400).send({
                error: later
                    ? `${pokemon.name} learns ${learn} at level ${later.level}.`
                    : `${pokemon.name} can't learn ${learn} by leveling up.`,
            });
            return;
        }
        if (forget !== undefined && !known.includes(forget)) {
            res.status(400).send({ error: `${pokemon.name} doesn't know ${forget}.` });
            return;
        }
        if (forget === undefined && known.length >= MAX_MOVES) {
            res.status(409).send({ error: `${pokemon.name} already knows ${MAX_MOVES} moves. Say which one to forget.` });
            return;
        }

        const moves = forget === undefined ? [...known, learn] : known.map((name) => (name === forget ? learn : name));
        await setLearnedMoves(ownerOf(req), pokemon.id, moves);
        res.status(200).send(await findPokemonById(pokemon.id, ownerOf(req)));
    } catch (error) {
        console.error('Error learning move:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
};

// DELETE /pokemon/:id/moves/:move
// A pokemon always keeps at least one move.
export const forgetMove = async (req, res) => {
    try {
        const pokemon = await ownedOrError(req, res);
        if (!pokemon) return;

        const known = knownNames(pokemon);
        const move = req.params.move;
        if (!known.includes(move)) {
            res.status(404).send({ error: `${pokemon.name} doesn't know ${move}.` });
            return;
        }
        if (known.length === 1) {
            res.status(409).send({ error: `${pokemon.name} has to know at least one move.` });
            return;
        }
        await setLearnedMoves(ownerOf(req), pokemon.id, known.filter((name) => name !== move));
        res.status(200).send(await findPokemonById(pokemon.id, ownerOf(req)));
    } catch (error) {
        console.error('Error forgetting move:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
};
