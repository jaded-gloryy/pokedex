import express from 'express';
import { 
    attackPokemon,
    fetchMoveFromPokeAPI
 } from '../controllers/moveController.js';

const movesRouter = express.Router();


movesRouter.get('/:name', fetchMoveFromPokeAPI);
movesRouter.post('/attack', attackPokemon);

export default movesRouter;