import express from 'express';
import {  
    getPokemonById, 
    getPokemon,
    addPokemonToPokedex ,
    encounterPokemon,
    getWildPokemon,
    removePokemonFromPokedex
    } from '../controllers/pokemonController.js';

//define the router
// mergeParams: also mounted at /players/:playerId/pokemon, where :playerId picks the pokedex
const pokemonRouter = express.Router({ mergeParams: true });

// define all routes
pokemonRouter.get('/', getPokemon);
pokemonRouter.get('/wild', getWildPokemon);          // a random uncaught pokemon, not caught yet
pokemonRouter.get('/:id', getPokemonById);
pokemonRouter.post('/', addPokemonToPokedex);
pokemonRouter.post('/encounter', encounterPokemon);   // adds a random pokemon not in the pokedex yet
pokemonRouter.delete('/:id', removePokemonFromPokedex)

export default pokemonRouter;