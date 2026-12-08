import { isValidName, isValidPokemonId } from "./validation.js";
import {
    getAllPokemon,
    findPokemonById,
    findPokemonByName,
    findCachedPokemon,
    cachePokemon,
    addPokemon,
    removePokemon
} from "../store.js";

const pokeBaseUrl = 'https://pokeapi.co/api/v2/pokemon/';

const pokemonData = {
    id: Number,
    name: String,
    imageUrl: String,
    types: Array,
    stats: {},
    moves: Array
}


const searchByName = async ( name ) => {
    if (isValidName(name)){
        const matchingPokemon = await findPokemonByName(name);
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
                learnedMoves: data.moves.slice(0,4).map((m) => {
                    return { 'name': m.move.name, 'url': m.move.url }
                })
            }
            return pokemonData;

        }
    } catch (error) {
        console.error('Error fetching Pokemon data:', error);
    }
}


// Species data from the cache, falling back to PokeAPI (and caching the result).
// New catches start with the first 4 moves the species can learn.
export const getSpecies = async (id) => {
    const cached = await findCachedPokemon(id);
    if (cached) {
        return { ...cached, learnedMoves: cached.moves.slice(0, 4) };
    }
    const fetched = await fetchPokemonDataExternal(id);
    if (fetched) await cachePokemon(fetched);
    return fetched;
};


export const getPokemon = async (req, res) => {
    // if theres a name in the query call searchbyname
    const name = req.query.name
    console.log('getting by name..')

    if (name) {
        const foundPokemon = await getPokemonByName(name)
        if (foundPokemon){
            res.status(200).send(foundPokemon)
            return;
        }
        res.status(404).send({error: 'Pokemon not found'})
        return;
    }
    // else return the whole pokedex
    res.status(200).send(await getAllPokemon())
}

const getPokemonByName = async (name) => {
    const foundPokemon = await searchByName(name);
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

    const foundPokemon = await findPokemonById(id)
    console.log('found by id: ', foundPokemon)
    if (!foundPokemon) {
        res.status(404).send({ error: 'Pokemon not found in your pokedex.' });
        return;
    }
    res.status(200).send(foundPokemon)
};


export const addPokemonToPokedex = async (req, res) => {
    // Express 5 leaves req.body undefined when no JSON body is sent
    const id = req.body?.id;

    if (!isValidPokemonId(id)) {
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }

    const alreadyExists = { error: 'Pokemon already exists in your collection.' };

    // Check before calling PokeAPI so duplicates fail fast
    if (await findPokemonById(id)) {
        res.status(400).send(alreadyExists);
        return;
    }

    const pokemonData = await getSpecies(id);
    if (!pokemonData) {
        res.status(404).send({ error: 'Pokemon not found in the external API.' });
        return;
    }

    // addPokemon checks again, in case another request saved it while we fetched
    if (!(await addPokemon(pokemonData))) {
        res.status(400).send(alreadyExists);
        return;
    }
    res.status(201).send(await findPokemonById(id));
};

// Ids a random encounter can pick from. Matches the range isValidPokemonId accepts.
const encounterIds = Array.from({ length: 150 }, (_, i) => i + 1);

// POST /pokemon/encounter
// Meets a random pokemon that isn't in the pokedex yet and adds it.
// Picks a random species that isn't in the pokedex yet and fetches it (cached after the
// first fetch). Sends the error and returns undefined if there's nothing to pick or PokeAPI fails.
const findWildPokemon = async (res) => {
    const caught = new Set((await getAllPokemon()).map((p) => Number(p.id)));
    const unseen = encounterIds.filter((id) => !caught.has(id));
    if (unseen.length === 0) {
        res.status(409).send({ error: 'You have caught every Pokemon already.' });
        return;
    }

    const id = unseen[Math.floor(Math.random() * unseen.length)];
    const pokemonData = await getSpecies(id);
    if (!pokemonData) {
        res.status(502).send({ error: 'Could not fetch a Pokemon from the external API. Try again.' });
        return;
    }
    return pokemonData;
};

// GET /pokemon/wild
// A random pokemon the player hasn't caught, without catching it. Catch it with POST /pokemon { id }.
export const getWildPokemon = async (req, res) => {
    try {
        const pokemonData = await findWildPokemon(res);
        if (!pokemonData) return;
        const { learnedMoves, ...species } = pokemonData;
        res.status(200).send(species);
    } catch (error) {
        console.error('Error finding a wild Pokemon:', error);
        res.status(500).send({ error: 'Internal server error' });
    }
};

export const encounterPokemon = async (req, res) => {
    const pokemonData = await findWildPokemon(res);
    if (!pokemonData) return;

    // Another request may have caught the same one while we fetched
    if (!(await addPokemon(pokemonData))) {
        res.status(409).send({ error: `${pokemonData.name} was just added to your pokedex. Try again.` });
        return;
    }
    res.status(201).send(await findPokemonById(pokemonData.id));
};

export const removePokemonFromPokedex = async (req, res) => {
    const id = req.params.id;

    if (!isValidPokemonId(id)) {
        res.status(400).send({ error: 'Invalid Pokemon ID. Please provide an integer between 0 and 150.' });
        return;
    }

    // try to delete the id. if you cant, return a message saying you haven't encountered that pokemon
    if (await removePokemon(id)) {
        res.status(200).send({ message: 'Pokemon deleted successfully.' });
    } else {
        res.status(404).send({ error: 'You have not encountered that Pokemon. Cannot delete.' });
    }
};