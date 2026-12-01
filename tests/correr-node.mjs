// Corre os testes no Node (opcional): node tests/correr-node.mjs
import { correrTodos } from './harness.js';
import './check.test.js';
import './srs.test.js';

const falhas = await correrTodos((linha) => console.log(linha));
process.exitCode = falhas ? 1 : 0;
