// ينسخ صفحة الاستوديو إلى www/ ليغلّفها التطبيق (مصدر واحد للحقيقة: ../quran-studio/index.html)
const fs = require('fs'), path = require('path');
const out = path.join(__dirname, 'www');
fs.mkdirSync(out, { recursive: true });
fs.copyFileSync(path.join(__dirname, '..', 'quran-studio', 'index.html'), path.join(out, 'index.html'));
console.log('copied studio -> www/index.html');
