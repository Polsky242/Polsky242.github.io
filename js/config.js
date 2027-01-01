// Всё, что зависит от внешних сервисов, собрано здесь.

export const CONFIG = {
  // Через этот сервер браузеры игроков находят друг друга. Сам разговор идёт напрямую между ними.
  // По умолчанию это общий бесплатный сервер PeerJS. Если заведёшь свой (пакет peer из npm), впиши его адрес сюда.
  peer: { host: '0.peerjs.com', port: 443, path: '/', secure: true },

  // STUN помогает узнать внешний адрес, TURN пересылает голос, если напрямую соединиться не вышло.
  // Пересылка тоже общая, от PeerJS, имя и пароль у неё публичные. Больше четырёх адресов замедляют соединение.
  ice: [
    { urls: ['stun:stun.l.google.com:19302'] },
    { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' },
  ],

  gemini: {
    ws: 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
    rest: 'https://generativelanguage.googleapis.com/v1beta',
    live: 'gemini-4-live',                // голос и мысли мастера, есть бесплатный тариф
    ears: 'gemini-transcribe-live-1',     // распознавание речи игроков, есть бесплатный тариф
    judge: 'gemini-3.5-flash-lite',       // решает, обращена ли фраза к мастеру, есть бесплатный тариф
  },
};

// Голоса мастера. Полный список из двух тысяч голосов есть в Google AI Studio.
export const VOICES = [
  { id: 'Charon', name: 'Спокойный, низкий' },
  { id: 'Algenib', name: 'Хриплый, старый' },
  { id: 'Fenrir', name: 'Азартный' },
  { id: 'Gacrux', name: 'Зрелый женский' },
  { id: 'Sulafat', name: 'Тёплый женский' },
  { id: 'Enceladus', name: 'Шёпот с придыханием' },
];

export const TONES = [
  { id: 'show', name: 'Весёлый', hint: 'как в «Подземельях Чикен Карри»', text: 'весёлый ведущий: ирония, живые болтливые персонажи, смешные последствия неудач. Опасность при этом настоящая' },
  { id: 'classic', name: 'Классический', hint: 'сказочник у костра', text: 'рассказчик у костра: образно, спокойно, с паузами, с уважением к приключению' },
  { id: 'dark', name: 'Мрачный', hint: 'тихо и тревожно', text: 'мрачный рассказчик: говоришь тихо и скупо, тянешь тревогу, показываешь детали, от которых не по себе. Юмор только чёрный и редкий' },
];
