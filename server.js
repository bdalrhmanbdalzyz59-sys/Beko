const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http, { maxHttpBufferSize: 5e6 });
const webpush = require('web-push');
const fs = require('fs');

app.use(express.json());
app.use(express.static('public'));

let vapidKeys = fs.existsSync('vapid.json') ? JSON.parse(fs.readFileSync('vapid.json')) : webpush.generateVAPIDKeys();
if (!fs.existsSync('vapid.json')) fs.writeFileSync('vapid.json', JSON.stringify(vapidKeys));
webpush.setVapidDetails('mailto:game@example.com', vapidKeys.publicKey, vapidKeys.privateKey);

let subscriptions = [];
let onlineUsers = new Set();
let serverScores = fs.existsSync('scores.json') ? JSON.parse(fs.readFileSync('scores.json')) : {};

app.get('/vapidPublicKey', (req, res) => res.send(vapidKeys.publicKey));
app.post('/subscribe', (req, res) => {
  const sub = req.body;
  if (!subscriptions.find(s => s.endpoint === sub.endpoint)) subscriptions.push(sub);
  res.status(201).json({});
});

io.on('connection', (socket) => {
  onlineUsers.add(socket.id);
  io.emit('statusUpdate', onlineUsers.size);
  socket.emit('syncScores', serverScores);

  socket.on('move', (data) => socket.broadcast.emit('move', data));
  socket.on('reset', () => io.emit('reset'));
  socket.on('voice', (audio) => socket.broadcast.emit('voice', audio));
  socket.on('micState', (data) => socket.broadcast.emit('micState', data));
  socket.on('emoji', (em) => socket.broadcast.emit('emoji', em));
  socket.on('profile', (prof) => socket.broadcast.emit('profile', prof));

  socket.on('updateScores', (newScores) => {
    serverScores = newScores;
    fs.writeFileSync('scores.json', JSON.stringify(serverScores));
    socket.broadcast.emit('syncScores', serverScores);
  });

  socket.on('chat', (msg) => {
    socket.broadcast.emit('chat', msg);
    if (onlineUsers.size < 2) {
      const payload = JSON.stringify({ title: 'رسالة من لعبتنا 💬', body: msg });
      subscriptions.forEach(sub => webpush.sendNotification(sub, payload).catch(() => {}));
    }
  });

  socket.on('disconnect', () => {
    onlineUsers.delete(socket.id);
    io.emit('statusUpdate', onlineUsers.size);
    socket.broadcast.emit('micState', { talking: false });
  });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, () => console.log('Server running on port ' + PORT));
