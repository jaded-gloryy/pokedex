import { readFile, writeFile, rename } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// The pokedex lives in data.json as { "pokemon": [ ... ] }.
// Set POKEDEX_DATA_FILE to use a different file (the tests do this).
const defaultDataFile = fileURLToPath(new URL('./data.json', import.meta.url));
const dataFile = () => process.env.POKEDEX_DATA_FILE || defaultDataFile;

const emptyData = () => ({ pokemon: [] });

// Reads the file on every call so it is always the source of truth.
// A missing or empty file counts as an empty pokedex.
const readData = async () => {
    let text;
    try {
        text = await readFile(dataFile(), 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return emptyData();
        throw error;
    }
    if (!text.trim()) return emptyData();

    const data = JSON.parse(text);
    return { ...data, pokemon: Array.isArray(data.pokemon) ? data.pokemon : [] };
};

// Writes to a temp file then renames it, so a crash mid-write
// can't leave data.json half written.
const writeData = async (data) => {
    const file = dataFile();
    const tempFile = `${file}.tmp`;
    await writeFile(tempFile, JSON.stringify(data, null, 2) + '\n');
    await rename(tempFile, file);
};

// Runs read-modify-write changes one at a time, so two requests
// arriving together can't overwrite each other's changes.
let writeQueue = Promise.resolve();
const updateData = (change) => {
    const run = writeQueue.then(async () => {
        const data = await readData();
        const { result, changed } = await change(data);
        if (changed) await writeData(data);
        return result;
    });
    writeQueue = run.catch(() => {});
    return run;
};

export const getAllPokemon = async () => (await readData()).pokemon;

export const findPokemonById = async (id) =>
    (await getAllPokemon()).find((p) => p.id == id);

export const findPokemonByName = async (name) =>
    (await getAllPokemon()).find((p) => p.name.toLowerCase() === name.toLowerCase());

// Returns false if a pokemon with that id is already saved.
export const addPokemon = (pokemon) =>
    updateData((data) => {
        if (data.pokemon.some((p) => p.id == pokemon.id)) {
            return { result: false, changed: false };
        }
        data.pokemon.push(pokemon);
        return { result: true, changed: true };
    });

// Returns false if no pokemon with that id was saved.
export const removePokemon = (id) =>
    updateData((data) => {
        const index = data.pokemon.findIndex((p) => p.id == id);
        if (index === -1) {
            return { result: false, changed: false };
        }
        data.pokemon.splice(index, 1);
        return { result: true, changed: true };
    });
