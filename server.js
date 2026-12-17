const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const PORT = 8080;
const DB_PATH = path.join(__dirname, 'vibe_db.json');

const clients = new Map();
const bannedIds = new Set();

const DEFAULT_COMMUNITIES = [
    {
        id: 'comm_webdev',
        name: 'Web Development',
        category: 'IT и Код',
        type: 'group',
        icon: '💻',
        description: 'Всё о верстке, WebSockets, базах данных и дизайне сайтов.',
        ownerId: 'system',
        ownerName: 'Система VIBE',
        members: ['system', 'm1', 'm2', 'm3'],
        posts: [
            {
                id: 'cpost_1',
                author: 'Мирас',
                text: 'Запустили локальный WebSocket-сервер на чистом Node.js без лишних зависимостей 🚀',
                time: '12:30',
                likes: 7
            }
        ]
    },
    {
        id: 'comm_cybersport',
        name: 'Локальные турниры CS 2 / MC',
        category: 'Игры',
        type: 'group',
        icon: '🎮',
        description: 'Собираем составы на вечерние катки по локальной Wi-Fi сети.',
        ownerId: 'system',
        ownerName: 'Система VIBE',
        members: ['system', 'm1', 'm2'],
        posts: [
            {
                id: 'cpost_2',
                author: 'Тамирлан',
                text: 'Кто сегодня в 20:00 в CS 2 по локалке? Залетайте в общий Wi-Fi чат!',
                time: '14:15',
                likes: 5
            }
        ]
    },
    {
        id: 'comm_sport',
        name: 'Спорт и Пробежки',
        category: 'Спорт',
        type: 'public',
        icon: '🏀',
        description: 'Официальный паблик: сборы на баскетбол, утренние пробежки и тренировки.',
        ownerId: 'system',
        ownerName: 'Мирас и Тамирлан',
        members: ['system', 'm1', 'm2', 'm3', 'm4'],
        posts: [
            {
                id: 'cpost_3',
                author: 'Мирас и Тамирлан',
                text: 'Сегодня в 18:30 сбор на площадке — разминка, броски и игра 3х3.',
                time: '15:00',
                likes: 11
            }
        ]
    }
];

const DEFAULT_USERS = [
    { clientId: 'u_miras', username: 'Мирас', handle: '@miras', avatar: '🧑‍💻', bio: 'Разработчик VIBE • Node.js & WebSockets', role: 'admin', banned: false, lastSeen: 'В сети' },
    { clientId: 'u_tamirlan', username: 'Тамирлан', handle: '@tamirlan', avatar: '🎧', bio: 'Сетевые технологии, CS 2 и музыка', role: 'moderator', banned: false, lastSeen: 'В сети' },
    { clientId: 'u_alina', username: 'Алина', handle: '@alina_design', avatar: '🎨', bio: 'UI/UX дизайн и пастельные темы', role: 'user', banned: false, lastSeen: 'Недавно' },
    { clientId: 'u_dias', username: 'Диас', handle: '@dias_net', avatar: '🛡️', bio: 'Администрирование сетей и Cisco', role: 'user', banned: false, lastSeen: 'Недавно' }
];

function loadDatabase() {
    try {
        if (fs.existsSync(DB_PATH)) {
            const raw = fs.readFileSync(DB_PATH, 'utf8');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed.bannedIds)) {
                parsed.bannedIds.forEach(id => bannedIds.add(id));
            }
            return {
                users: Array.isArray(parsed.users) ? parsed.users : [...DEFAULT_USERS],
                posts: Array.isArray(parsed.posts) ? parsed.posts : [],
                stories: Array.isArray(parsed.stories) ? parsed.stories : [],
                messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
                communities: Array.isArray(parsed.communities) ? parsed.communities : [...DEFAULT_COMMUNITIES]
            };
        }
    } catch (err) {
        console.error('⚠️ Ошибка чтения vibe_db.json, создаём новую БД:', err.message);
    }
    const initial = {
        users: [...DEFAULT_USERS],
        posts: [],
        stories: [],
        messages: {},
        communities: [...DEFAULT_COMMUNITIES],
        bannedIds: []
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
}

const db = loadDatabase();
const communitiesState = db.communities;

let saveTimer = null;
function saveDatabase() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        try {
            const snapshot = {
                users: db.users,
                posts: db.posts.slice(0, 200),
                stories: db.stories.slice(0, 50),
                messages: db.messages,
                communities: communitiesState,
                bannedIds: Array.from(bannedIds)
            };
            fs.writeFileSync(DB_PATH, JSON.stringify(snapshot, null, 2), 'utf8');
        } catch (err) {
            console.error('⚠️ Ошибка сохранения vibe_db.json:', err.message);
        }
    }, 150);
}

function upsertUserInDb(userObj) {
    if (!userObj || !userObj.clientId) return;
    const existing = db.users.find(u => u.clientId === userObj.clientId);
    const cleanHandle = userObj.handle || ('@' + String(userObj.username || 'user').toLowerCase().replace(/[^a-zа-я0-9_]/gi, '_'));
    if (existing) {
        if (userObj.username) existing.username = userObj.username;
        if (userObj.handle) existing.handle = userObj.handle;
        if (userObj.avatar) existing.avatar = userObj.avatar;
        if (userObj.bio !== undefined) existing.bio = userObj.bio;
        if (userObj.role) existing.role = userObj.role;
        existing.banned = bannedIds.has(existing.clientId) || Boolean(userObj.banned);
        existing.lastSeen = userObj.lastSeen || new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    } else {
        db.users.unshift({
            clientId: userObj.clientId,
            username: userObj.username || 'Участник',
            handle: cleanHandle,
            avatar: userObj.avatar || '😎',
            bio: userObj.bio || 'Участник локальной сети VIBE',
            role: userObj.role || 'user',
            banned: bannedIds.has(userObj.clientId),
            lastSeen: 'В сети'
        });
    }
    saveDatabase();
}

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml'
};

function getLocalIPs() {
    const interfaces = os.networkInterfaces();
    const ips = [];

    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                const lower = name.toLowerCase();
                const isVirtual = /virtual|vmware|vbox|hyper-v|wsl|docker|radmin|zerotier|tailscale|hamachi/.test(lower);
                const isWifi = /wi-fi|wifi|wlan|беспровод/.test(lower);
                const priority = isWifi ? 0 : (isVirtual ? 2 : 1);
                ips.push({ name, address: iface.address, priority });
            }
        }
    }

    ips.sort((a, b) => a.priority - b.priority);
    return ips;
}

const server = http.createServer((req, res) => {
    const [rawPath, rawQuery = ''] = req.url.split('?');
    const cleanUrl = decodeURIComponent(rawPath);

    if (cleanUrl === '/api/network-info') {
        const ips = getLocalIPs();
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.json'] });
        return res.end(JSON.stringify({
            port: PORT,
            primaryIp: ips[0] ? ips[0].address : 'localhost',
            ips
        }));
    }

    if (cleanUrl === '/api/db-state') {
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.json'] });
        return res.end(JSON.stringify({
            users: getAllDirectoryUsers(),
            posts: db.posts,
            stories: db.stories,
            messages: db.messages,
            communities: communitiesState
        }));
    }

    if (cleanUrl === '/api/search-users') {
        const params = new URLSearchParams(rawQuery);
        const q = (params.get('q') || '').trim().toLowerCase();
        const allUsers = getAllDirectoryUsers();
        const filtered = !q
            ? allUsers
            : allUsers.filter(u =>
                (u.username || '').toLowerCase().includes(q) ||
                (u.handle || '').toLowerCase().includes(q) ||
                (u.bio || '').toLowerCase().includes(q)
            );
        res.writeHead(200, { 'Content-Type': MIME_TYPES['.json'] });
        return res.end(JSON.stringify({ users: filtered }));
    }

    let targetFile;
    if (cleanUrl === '/' || cleanUrl === '/index.html' || cleanUrl === '/main.html') {
        const indexCandidate = path.join(__dirname, 'index.html');
        const mainCandidate = path.join(__dirname, 'main.html');
        targetFile = fs.existsSync(mainCandidate) ? mainCandidate : indexCandidate;
    } else {
        targetFile = path.join(__dirname, cleanUrl);
    }

    const resolvedBase = path.resolve(__dirname);
    const resolvedTarget = path.resolve(targetFile);
    if (!resolvedTarget.startsWith(resolvedBase)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Доступ запрещён');
    }

    fs.readFile(resolvedTarget, (err, data) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            return res.end('Файл не найден');
        }
        const ext = path.extname(resolvedTarget).toLowerCase();
        const contentType = MIME_TYPES[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
    });
});

function encodeFrame(text) {
    const payload = Buffer.from(text, 'utf8');
    const len = payload.length;

    if (len < 126) {
        return Buffer.concat([Buffer.from([0x81, len]), payload]);
    } else if (len < 65536) {
        const header = Buffer.alloc(4);
        header[0] = 0x81;
        header[1] = 126;
        header.writeUInt16BE(len, 2);
        return Buffer.concat([header, payload]);
    } else {
        const header = Buffer.alloc(10);
        header[0] = 0x81;
        header[1] = 127;
        header.writeBigUInt64BE(BigInt(len), 2);
        return Buffer.concat([header, payload]);
    }
}

function decodeFrame(buffer) {
    if (buffer.length < 2) return null;
    const opcode = buffer[0] & 0x0f;
    if (opcode === 0x8) return { close: true };

    const masked = (buffer[1] & 0x80) !== 0;
    let payloadLen = buffer[1] & 0x7f;
    let offset = 2;

    if (payloadLen === 126) {
        if (buffer.length < 4) return null;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
    } else if (payloadLen === 127) {
        if (buffer.length < 10) return null;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
    }

    let maskKey = null;
    if (masked) {
        if (buffer.length < offset + 4) return null;
        maskKey = buffer.subarray(offset, offset + 4);
        offset += 4;
    }

    if (buffer.length < offset + payloadLen) return null;
    const data = Buffer.from(buffer.subarray(offset, offset + payloadLen));

    if (masked && maskKey) {
        for (let i = 0; i < data.length; i++) {
            data[i] ^= maskKey[i % 4];
        }
    }

    return { close: false, text: data.toString('utf8') };
}

function broadcast(obj, excludeSocket = null) {
    const frame = encodeFrame(JSON.stringify(obj));
    for (const sock of clients.keys()) {
        if (sock !== excludeSocket && !sock.destroyed) {
            sock.write(frame);
        }
    }
}

function sendToSocket(sock, obj) {
    if (sock && !sock.destroyed) {
        sock.write(encodeFrame(JSON.stringify(obj)));
    }
}

function getUsersSnapshot() {
    const list = [];
    for (const info of clients.values()) {
        list.push({
            clientId: info.clientId,
            username: info.username,
            role: info.role,
            banned: bannedIds.has(info.clientId) || Boolean(info.banned)
        });
    }
    return list;
}

function getAllDirectoryUsers() {
    const onlineIds = new Set();
    for (const info of clients.values()) {
        if (info.clientId) onlineIds.add(info.clientId);
    }
    return db.users.map(u => ({
        ...u,
        online: onlineIds.has(u.clientId),
        banned: bannedIds.has(u.clientId) || Boolean(u.banned)
    }));
}

function broadcastUsersSync() {
    broadcast({
        type: 'users_sync',
        users: getUsersSnapshot(),
        directory: getAllDirectoryUsers()
    });
}

function broadcastCommunitiesSync(extraEvent = null) {
    saveDatabase();
    broadcast({ type: 'communities_sync', communities: communitiesState, event: extraEvent });
}

server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    if (!key) {
        socket.destroy();
        return;
    }

    const acceptKey = crypto
        .createHash('sha1')
        .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
        .digest('base64');

    socket.write(
        'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${acceptKey}\r\n\r\n`
    );

    clients.set(socket, { clientId: null, username: 'Гость', role: 'user', banned: false });
    console.log(`🟢 Устройство подключилось. Онлайн: ${clients.size}`);
    broadcast({ type: 'online_count', count: clients.size });

    sendToSocket(socket, {
        type: 'db_init',
        users: getAllDirectoryUsers(),
        posts: db.posts,
        stories: db.stories,
        messages: db.messages,
        communities: communitiesState
    });
    sendToSocket(socket, { type: 'communities_sync', communities: communitiesState });

    socket.on('data', (chunk) => {
        const frame = decodeFrame(chunk);
        if (!frame) return;

        if (frame.close) {
            socket.end();
            return;
        }

        if (frame.text) {
            try {
                const parsed = JSON.parse(frame.text);
                const senderMeta = clients.get(socket);

                if (parsed.type === 'presence' && senderMeta) {
                    senderMeta.clientId = parsed.senderId || senderMeta.clientId;
                    senderMeta.username = parsed.username || senderMeta.username;
                    senderMeta.role = parsed.role || senderMeta.role;
                    senderMeta.banned = bannedIds.has(senderMeta.clientId);

                    upsertUserInDb({
                        clientId: senderMeta.clientId,
                        username: senderMeta.username,
                        handle: parsed.handle,
                        avatar: parsed.avatar,
                        bio: parsed.bio,
                        role: senderMeta.role,
                        banned: senderMeta.banned,
                        lastSeen: 'В сети'
                    });

                    if (senderMeta.banned) {
                        sendToSocket(socket, {
                            type: 'admin_account_action',
                            targetId: senderMeta.clientId,
                            action: 'ban'
                        });
                    }
                    broadcast(parsed, socket);
                    broadcastUsersSync();
                    return;
                }

                if ((parsed.type === 'wifi_chat' || parsed.type === 'wifi_post' || parsed.type === 'wifi_story' || parsed.type === 'community_create' || parsed.type === 'community_post') && senderMeta?.clientId && bannedIds.has(senderMeta.clientId)) {
                    sendToSocket(socket, {
                        type: 'admin_account_action',
                        targetId: senderMeta.clientId,
                        action: 'ban'
                    });
                    return;
                }

                if (parsed.type === 'wifi_post' && parsed.post) {
                    if (!db.posts.some(p => p.id === parsed.post.id)) {
                        db.posts.unshift(parsed.post);
                        saveDatabase();
                    }
                }

                if (parsed.type === 'wifi_post_like' && parsed.postId) {
                    const targetPost = db.posts.find(p => p.id === parsed.postId);
                    if (targetPost && typeof parsed.likes === 'number') {
                        targetPost.likes = parsed.likes;
                        saveDatabase();
                    }
                }

                if (parsed.type === 'wifi_post_comment' && parsed.postId && parsed.comment) {
                    const targetPost = db.posts.find(p => p.id === parsed.postId);
                    if (targetPost) {
                        targetPost.comments = targetPost.comments || [];
                        targetPost.comments.push(parsed.comment);
                        saveDatabase();
                    }
                }

                if (parsed.type === 'wifi_post_delete' && parsed.postId) {
                    db.posts = db.posts.filter(p => p.id !== parsed.postId);
                    saveDatabase();
                }

                if (parsed.type === 'wifi_story' && parsed.story) {
                    if (!db.stories.some(s => s.id === parsed.story.id)) {
                        db.stories.unshift(parsed.story);
                        saveDatabase();
                    }
                }

                if (parsed.type === 'wifi_chat' && parsed.roomId && parsed.message) {
                    db.messages[parsed.roomId] = db.messages[parsed.roomId] || [];
                    db.messages[parsed.roomId].push(parsed.message);
                    if (db.messages[parsed.roomId].length > 150) {
                        db.messages[parsed.roomId] = db.messages[parsed.roomId].slice(-150);
                    }
                    saveDatabase();
                }

                if (parsed.type === 'community_create' && parsed.community) {
                    if (!communitiesState.some(c => c.id === parsed.community.id)) {
                        communitiesState.unshift(parsed.community);
                    }
                    broadcastCommunitiesSync({
                        kind: 'created',
                        actorName: parsed.community.ownerName || 'Участник',
                        communityId: parsed.community.id,
                        communityName: parsed.community.name
                    });
                    return;
                }

                if (parsed.type === 'community_membership' && parsed.communityId && parsed.clientId) {
                    const comm = communitiesState.find(c => c.id === parsed.communityId);
                    if (comm) {
                        const idx = comm.members.indexOf(parsed.clientId);
                        if (parsed.joined && idx === -1) {
                            comm.members.push(parsed.clientId);
                        } else if (!parsed.joined && idx !== -1) {
                            comm.members.splice(idx, 1);
                        }
                        broadcastCommunitiesSync({
                            kind: parsed.joined ? 'joined' : 'left',
                            actorId: parsed.clientId,
                            actorName: parsed.username || 'Участник',
                            communityId: comm.id,
                            communityName: comm.name
                        });
                    }
                    return;
                }

                if (parsed.type === 'community_post' && parsed.communityId && parsed.post) {
                    const comm = communitiesState.find(c => c.id === parsed.communityId);
                    if (comm && !comm.posts.some(p => p.id === parsed.post.id)) {
                        comm.posts.unshift(parsed.post);
                        broadcastCommunitiesSync({
                            kind: 'post',
                            actorId: parsed.senderId || null,
                            actorName: parsed.post.author || 'Участник',
                            communityId: comm.id,
                            communityName: comm.name,
                            preview: parsed.post.text
                        });
                    }
                    return;
                }

                if (parsed.type === 'community_delete_post' && parsed.communityId && parsed.postId) {
                    const comm = communitiesState.find(c => c.id === parsed.communityId);
                    if (comm) {
                        comm.posts = comm.posts.filter(p => p.id !== parsed.postId);
                        broadcastCommunitiesSync();
                    }
                    return;
                }

                if (parsed.type === 'community_delete' && parsed.communityId) {
                    const idx = communitiesState.findIndex(c => c.id === parsed.communityId);
                    if (idx !== -1) {
                        communitiesState.splice(idx, 1);
                        broadcastCommunitiesSync();
                    }
                    return;
                }

                if (parsed.type === 'admin_account_action') {
                    if (parsed.action === 'ban' && parsed.targetId) {
                        bannedIds.add(parsed.targetId);
                    } else if (parsed.action === 'unban' && parsed.targetId) {
                        bannedIds.delete(parsed.targetId);
                    }
                    for (const info of clients.values()) {
                        if (info.clientId === parsed.targetId) {
                            if (parsed.action === 'rename' && parsed.newUsername) info.username = parsed.newUsername;
                            if (parsed.action === 'role' && parsed.newRole) info.role = parsed.newRole;
                            if (parsed.action === 'ban') info.banned = true;
                            if (parsed.action === 'unban') info.banned = false;
                        }
                    }
                    const dbUser = db.users.find(u => u.clientId === parsed.targetId);
                    if (dbUser) {
                        if (parsed.action === 'rename' && parsed.newUsername) dbUser.username = parsed.newUsername;
                        if (parsed.action === 'role' && parsed.newRole) dbUser.role = parsed.newRole;
                        if (parsed.action === 'ban') dbUser.banned = true;
                        if (parsed.action === 'unban') dbUser.banned = false;
                    }
                    saveDatabase();
                    broadcast(parsed, socket);
                    broadcastUsersSync();
                    return;
                }

                broadcast(parsed, socket);
            } catch (e) {
                console.error('Ошибка JSON:', e.message);
            }
        }
    });

    const cleanup = () => {
        if (clients.delete(socket)) {
            console.log(`🔴 Устройство отключилось. Онлайн: ${clients.size}`);
            broadcast({ type: 'online_count', count: clients.size });
            broadcastUsersSync();
        }
    };

    socket.on('close', cleanup);
    socket.on('error', cleanup);
});

server.listen(PORT, '0.0.0.0', () => {
    const ips = getLocalIPs();
    console.log('===================================================');
    console.log('🚀 Соцсеть VIBE запущена в Wi-Fi сети!');
    console.log(`💾 База данных:  ${DB_PATH}`);
    console.log(`💻 На этом ПК:   http://localhost:${PORT}`);
    if (ips.length) {
        console.log('📱 Откройте на телефоне / другом устройстве (в том же Wi-Fi):');
        ips.forEach(({ name, address }) => {
            console.log(`👉 http://${address}:${PORT}   (${name})`);
        });
    } else {
        console.log('⚠️ Локальный IPv4 не найден — проверьте подключение к Wi-Fi.');
    }
    console.log('===================================================');
});