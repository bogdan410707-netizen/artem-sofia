/*
  ОТВЕТЫ ГОСТЕЙ И ФОТО -> TELEGRAM (Cloudflare Worker)

  1. Telegram: напишите @BotFather, команда /newbot. Он пришлёт токен бота.
  2. Напишите своему новому боту «привет». Чтобы ответы видели оба: создайте группу, добавьте в неё бота
     и отправьте там команду /start.
  3. dash.cloudflare.com: Workers & Pages, Create application, Hello World, Deploy.
     Затем Edit code: удалите всё, вставьте этот файл, Deploy.
  4. Settings, Variables and Secrets, Add: тип Secret, имя BOT_TOKEN, значение: токен из шага 1. Deploy.
  5. Откройте адрес воркера в браузере: страница покажет CHAT_ID. Добавьте его так же, секретом CHAT_ID. Deploy.
     Обновите страницу: там будет «Всё подключено».
  6. Адрес воркера впишите в index.html: RSVP_URL: 'https://....workers.dev'
  7. После публикации сайта добавьте переменную ALLOWED_ORIGIN с его адресом без косой черты в конце,
     например https://artem-sofia.kz. Тогда чужие сайты не смогут отправлять ответы через ваш воркер.

  Токен хранится только в Cloudflare. В index.html его вписывать нельзя.
*/
export default {
  async fetch(request, env) {
    const token = (env.BOT_TOKEN || '').trim(), chat = (env.CHAT_ID || '').trim(), allowed = (env.ALLOWED_ORIGIN || '*').trim().replace(/\/$/, '') || '*';
    const api = 'https://api.telegram.org/bot' + token + '/';
    const cors = { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
    const reply = (status, ok) => new Response(JSON.stringify({ ok }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    const page = text => new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    // Страница-подсказка для настройки. Токен она не показывает, список чатов виден только пока CHAT_ID не задан.
    if (request.method === 'GET') {
      if (new URL(request.url).pathname !== '/') return new Response('', { status: 404 });
      if (!token) return page('Шаг 1 из 2. Добавьте секрет BOT_TOKEN: Settings, Variables and Secrets.');
      try {
        const me = await (await fetch(api + 'getMe')).json();
        if (!me.ok) return page('Telegram не принял BOT_TOKEN. Скопируйте токен у @BotFather ещё раз, целиком и без пробелов.');
        if (chat) {
          const c = await (await fetch(api + 'getChat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat }) })).json();
          return page(c.ok ? 'Всё подключено. Впишите адрес этой страницы в index.html, в RSVP_URL.' : 'Бот работает, но не видит чат из CHAT_ID. Напишите боту «привет» (в группе: /start) и проверьте число.');
        }
        const upd = await (await fetch(api + 'getUpdates')).json(), found = new Map();
        for (const u of upd.result || []) { const c = (u.message || u.my_chat_member || u.edited_message || {}).chat; if (c) found.set(c.id, c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || 'чат'); }
        if (!found.size) return page('Бот @' + me.result.username + ' работает. Напишите ему «привет» (в группе: /start) и обновите эту страницу.');
        return page('Шаг 2 из 2. Добавьте секрет CHAT_ID с нужным числом:\n\n' + [...found].map(([id, n]) => id + '   ' + n).join('\n') + '\n\nЧисло группы начинается с минуса, минус тоже нужен.');
      } catch (e) { return page('Не получилось связаться с Telegram. Обновите страницу через минуту.'); }
    }

    if (request.method !== 'POST') return reply(405, false);
    if (allowed !== '*' && request.headers.get('Origin') !== allowed) return reply(403, false);
    if (!token || !chat) return reply(503, false);

    const clean = (v, n) => String(v == null ? '' : v).slice(0, n).trim();
    const type = request.headers.get('Content-Type') || '';
    try {
      // Фото от гостя: отправляем файлом, чтобы Telegram не сжимал снимок
      if (type.includes('multipart/form-data')) {
        const form = await request.formData(), photo = form.get('photo');
        if (!photo || typeof photo === 'string' || photo.size > 20e6) return reply(400, false);
        if (!/^image\/(?!svg)/.test(photo.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(photo.name)) return reply(400, false);
        const out = new FormData();
        out.append('chat_id', chat);
        out.append('caption', 'Фото от гостя: ' + (clean(form.get('name'), 80) || 'без имени'));
        out.append('document', photo, photo.name || 'photo.jpg');
        const res = await fetch(api + 'sendDocument', { method: 'POST', body: out });
        return reply(res.ok ? 200 : 502, res.ok);
      }
      // Ответ на приглашение
      const d = await request.json();
      const name = clean(d.name, 80), phone = clean(d.phone, 20), answer = clean(d.answer, 20), wish = clean(d.wish, 400);
      if (name.length < 2 || phone.replace(/\D/g, '').length < 10 || !['Приду', 'Не приду'].includes(answer)) return reply(400, false);
      const coming = answer === 'Приду', guests = Math.max(1, Math.min(10, parseInt(d.guests, 10) || 1));
      const text = (coming ? '✅ ' : '❌ ') + name + '\n' + answer + (coming ? '\nГостей: ' + guests : '') + '\nТелефон: ' + phone + (coming && wish ? '\nПожелания: ' + wish : '');
      const res = await fetch(api + 'sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text }) });
      return reply(res.ok ? 200 : 502, res.ok);
    } catch (e) {
      return reply(400, false);
    }
  }
};
