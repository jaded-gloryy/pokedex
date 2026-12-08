import express from 'express';
import cors from 'cors';
import pokemonRouter from './routes/pokemon.js';
import movesRouter from './routes/moves.js';
import battleRouter from './routes/battle.js';
import playersRouter from './routes/players.js';


const app = express();
const PORT = 3000


app.use(cors());
app.use(express.json());
app.use('/pokemon', pokemonRouter);
app.use('/moves', movesRouter);
app.use('/battle', battleRouter);
app.use('/players', playersRouter);


app.listen(PORT, () => {
  console.log(`App listening on port ${PORT}`);
});