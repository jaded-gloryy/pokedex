import express from 'express';
import { 
    attackPokemon,
    fetchMoveFromPokeAPI,
    fetchMoveFromPokeAPIByName
 } from '../controllers/moveController.js';

const movesRouter = express.Router();


movesRouter.get('/', fetchMoveFromPokeAPIByName);   // GET /moves?name=ember
movesRouter.get('/:id', fetchMoveFromPokeAPI);       // GET /moves/52
movesRouter.post('/attack', attackPokemon);

export default movesRouter;