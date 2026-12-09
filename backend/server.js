const path = require('path');
const express = require('express');
const apiRouter = require('./src/routes/api');
const { startScheduler } = require('./src/scheduler');

const app = express();
const PORT = process.env.PORT || 1284;

app.use('/api', apiRouter);
app.use(express.static(path.join(__dirname, 'public')));

app.listen(PORT, () => {
  console.log(`Bảng giá vàng đang chạy tại http://localhost:${PORT}`);
  startScheduler();
});
