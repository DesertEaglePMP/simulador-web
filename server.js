// Servidor Node para desarrollo local o para Render, Railway, Fly.io, un VPS, etc.
require('dotenv').config();
const path = require('path');
const express = require('express');
const app = require('./server/app');

const site = express();
site.use(app);
site.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));
site.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
const PORT = process.env.PORT || 3000;
site.listen(PORT, () => console.log(`Simulador Académico en http://localhost:${PORT}${process.env.MOCK_AI === '1' ? '  (MODO PRUEBA: IA simulada)' : ''}`));
