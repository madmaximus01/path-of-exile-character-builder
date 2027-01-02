'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { StringDecoder } = require('string_decoder');

// each rule matches the game's own line from its start (date, time, two numbers, [KIND Client n]), so chat, whose lines
// start "] #Name:", "] $Name:" or "] @From Name:" and can hold any words, never counts; a character's name has no spaces
const HEAD = String.raw`^\d{4}/\d\d/\d\d \d\d:\d\d:\d\d \d+ [0-9a-f]+ `;
// a level up in each of the game's languages (27 Dec 2026: only the English one was read, so with the game in another language the
// overlay never knew a level). The game's own texts: its BackendErrors table, "LevelUp"; the area lines are English in all of them
const LEVEL_UP = ['{0} ({1}) is now level {2}', '{0} ({1}) a atteint le niveau {2}.', '{0} ({1}) hat Stufe {2} erreicht.', '{0} ({1})はレベル{2}になりました', '{0}({1}) 님이 {2}레벨이 되었습니다.',
  '{0} ({1}) chegou ao nível {2}', '{0} ({1}) достигает {2} уровня', '{0} ({1}) es ahora nivel {2}', '{0} ({1}) ขึ้นเลเวล {2} แล้ว', '{0}（{1}）目前等級： {2}'];
const LEVELS = LEVEL_UP.map((t) => new RegExp(HEAD + String.raw`\[INFO Client \d+\] : ` + t.replace(/[.()]/g, '\\$&').replace('{0}', String.raw`([^\s:()（）@#$]+)`).replace('{1}', '([^)）]+)').replace('{2}', String.raw`(\d+)`) + String.raw`\s*$`));
// the class as the game names it there -> its English name (the game's Characters and Ascendancy tables)
const CLASS = {
  Witch: 'Sorcière|Hexe|ウィッチ|위치|Bruxa|Ведьма|Bruja|女巫',
  Ranger: 'Rôdeuse|Waldläuferin|レンジャー|레인저|Patrulheira|Охотница|Exploradora|遊俠',
  Duelist: 'Duelliste|Duellant|デュエリスト|듀얼리스트|Duelista|Дуэлянт|決鬥者',
  Shadow: 'Ombre|Schatten|シャドウ|쉐도우|Sombra|Тень|暗影刺客',
  Warrior: 'Guerrier|Krieger|ウォーリアー|워리어|Guerreiro|Воин|Guerrero|戰士',
  Sorceress: 'Magicienne|Zauberin|ソーサラー|소서리스|Feiticeira|Чародейка|Hechicera|女術者',
  Huntress: 'Chasseresse|Jägerin|ハントレス|헌트리스|Caçadora|Копейщица|Cazadora|女獵人',
  Mercenary: 'Mercenaire|Söldner|マーセナリー|머서너리|Mercenário|Наёмник|Mercenario|傭兵',
  Monk: 'Moine|Mönch|モンク|몽크|Monge|Монах|Monje|僧侶',
  Druid: 'Druide|ドルイド|드루이드|Druida|Друид|德魯伊',
  Titan: 'タイタン|타이탄|Titã|Титан|Titán|泰坦',
  Warbringer: 'Héraut de la guerre|Kriegsbringer|ウォーブリンガー|워브링어|Arauto da Guerra|Вестник войны|Adalid de guerra|戰爭使者',
  'Smith of Kitava': 'Forgeron de Kitava|Schmied von Kitava|キタヴァの鍛冶屋|스미스 오브 키타바|Ferreiro de Kitava|Кузнец Китавы|Herrero de Kitava|奇塔弗工匠',
  Deadeye: 'Sagittaire|Scharfschützin|デッドアイ|데드아이|Atiradora|Снайпер|Tiradora|銳眼',
  Pathfinder: 'Exploratrice|Pfadfinderin|パスファインダー|패스파인더|Desbravadora|Следопыт|Rastreadora|追獵者',
  Amazon: 'Amazone|アマゾン|아마존|Amazona|Амазонка|亞馬遜',
  'Spirit Walker': 'Marcheuse spirituelle|Geistläuferin|スピリットウォーカー|스피릿 워커|Andarilha Espiritual|Ходящая среди духов|Caminante espiritual|魂靈行者',
  Ritualist: 'Ritualiste|Ritualistin|リチュアリスト|리추얼리스트|Ritualista|Ритуалист|儀式行者',
  Infernalist: 'Infernaliste|Infernalistin|インファーナリスト|인퍼널리스트|Infernalista|Инферналист|獄火師',
  'Blood Mage': 'Mage de sang|Blutmagierin|ブラッドメイジ|블러드 메이지|Maga Sangrenta|Маг крови|Maga de sangre|血法師',
  Lich: 'Liche|リッチ|리치|Лич|巫妖',
  'Abyssal Lich': 'Liche abyssale|Abgründiger Lich|アビサルリッチ|심연의 리치|Lich Abissal|Лич Бездны|Liche abisal|深淵妖巫',
  Stormweaver: 'Tisseuse d\'orages|Sturmweberin|ストームウィーバー|스톰위버|Tempesta|Ткач бурь|Tejetormentas|風暴編織者',
  Chronomancer: 'Chronomancienne|Chronomantin|クロノマンサー|크로노맨서|Cronomante|Хрономант|時空幻術師',
  'Disciple of Varashta': 'Disciple de Varashta|Jüngerin von Varashta|ヴァラシュタの弟子|디사이플 오브 바라시타|Discípula de Varashta|Ученица Варашты|瓦拉什塔門徒',
  'Master at Arms': 'Maître d\'armes|Waffenmeister|武具マスター|마스터 앳 암즈|Mestre de Armas|Мастер оружия|Maestro de armas|萬兵之主',
  Knight: 'Chevalier|Ritter|ナイト|나이트|Cavaleiro|Рыцарь|Caballero|斷罪驍騎',
  Tactician: 'Tacticien|Taktiker|タクティシャン|택티션|Estrategista|Тактик|Estratega|智勇軍師',
  Witchhunter: 'Chasseur de sorcières|Hexenjäger|ウィッチハンター|위치헌터|Caçador de Bruxas|Охотник на ведьм|Cazador de brujas|女巫獵人',
  'Gemling Legionnaire': 'Légionnaire Serti|Gemmling-Legionär|ジェムリングリージョネア|젬링 리저네어|Legionário Gemante|Легионер каменитов|Legionario gemita|古靈軍團',
  Oracle: 'Orakel|オラクル|오라클|Oráculo|Оракул|天啟先知',
  Shaman: 'Chaman|Schamane|シャーマン|샤먼|Xamã|Шаман|Chamán|狂徒薩滿',
  Assassin: 'Assassine|アサシン|어쌔신|Assassino|Убийца|Asesino|刺客',
  Infiltrator: 'Infiltrateur|Spion|インフィルトレイター|인필트레이터|Infiltrador|Лазутчик|Infiltrado|潛伏者',
  'Martial Artist': 'Artiste martial|Meister der Kampfkunst|マーシャルアーティスト|마셜 아티스트|Artista Marcial|Мастер боевых искусств|Artista marcial|武聖',
  Invoker: 'Évocateur|Heraufbeschwörer|インヴォーカー|인보커|Invocador|Заклинатель стихий|祈靈者',
  'Acolyte of Chayula': 'Acolyte de Chayula|Akolyth von Chayula|チャユラの信奉者|애컬라이트 오브 차율라|Acólito de Chayula|Служитель Чаюлы|夏烏拉侍僧',
};
const ENGLISH = new Map(Object.entries(CLASS).flatMap(([en, all]) => all.split('|').map((x) => [x, en])));
// a level up's line -> { name, cls, level }, or null
function levelUp(line) {
  if (!line.includes('] : ')) return null;
  for (const re of LEVELS) { const m = re.exec(line); if (m) return { name: m[1], cls: ENGLISH.get(m[2]) || m[2], level: +m[3] }; }
  return null;
}
const AREA = new RegExp(HEAD + String.raw`\[DEBUG Client \d+\] Generating level (\d+) area "([^"]+)"`);
const SCENE = new RegExp(HEAD + String.raw`\[INFO Client \d+\] \[SCENE\] Set Source \[(.+)\]\s*$`);
const REL = path.join('Path of Exile 2', 'logs', 'Client.txt');

// where the log can be: each Steam library (Steam's own list of them), then the game's own launcher's folders
function candidates() {
  const out = [];
  const steamRoots = process.platform === 'win32'
    ? ['C:\\Program Files (x86)\\Steam', 'C:\\Program Files\\Steam', ...[...'CDEFGHIJ'].flatMap((d) => [`${d}:\\Steam`, ...(d === 'C' ? [] : [`${d}:\\Program Files (x86)\\Steam`])])]      // (Steam itself on another disk: its list of libraries is there)
    : [path.join(os.homedir(), '.steam', 'steam'), path.join(os.homedir(), '.local', 'share', 'Steam'), path.join(os.homedir(), '.var', 'app', 'com.valvesoftware.Steam', 'data', 'Steam')];
  for (const root of steamRoots) {
    out.push(path.join(root, 'steamapps', 'common', REL));
    try {
      const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
      for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) out.push(path.join(m[1].replace(/\\\\/g, '\\'), 'steamapps', 'common', REL));
    } catch { /* no Steam there */ }
  }
  if (process.platform === 'win32') {
    for (const d of 'CDEFGHIJ') {
      out.push(`${d}:\\SteamLibrary\\steamapps\\common\\${REL}`);
      out.push(`${d}:\\Program Files (x86)\\Grinding Gear Games\\${REL}`, `${d}:\\Program Files\\Grinding Gear Games\\${REL}`, `${d}:\\Grinding Gear Games\\${REL}`);
    }
  }
  return [...new Set(out)];
}
function find(chosen) {
  if (chosen === false) return null;                          // (the test: no file at all)
  try { if (chosen && fs.statSync(chosen).isFile()) return chosen; } catch { /* gone */ }
  // the one written to last: an old game folder left behind (Steam before, GGG's launcher now) held a log nobody writes to
  let best = null, at = -1;
  for (const p of candidates()) try { const s = fs.statSync(p); if (s.isFile() && s.mtimeMs > at) { best = p; at = s.mtimeMs; } } catch { /* not there */ }
  return best;
}

// the reader: state = { file, chars: { name: { cls, level, when } }, char, zone, areaLevel, areaId, zoneWhen }
function reader({ chosen = null, every = 1000 } = {}) {
  const st = { file: null, chars: {}, char: null, zone: null, areaLevel: null, areaId: null, zoneWhen: null, lines: 0 };
  let pos = 0, rest = '', timer = null, looked0 = 0, quiet = Date.now(), looked = new Set();
  let decoder = new StringDecoder('utf8');                    // (a letter like \u00f6 cut in two by the end of a read is put together again)
  const when = (line) => line.slice(0, 19);
  function eat(text) {
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop();
    for (const line of lines) {
      st.lines++;
      const up = levelUp(line);
      if (up) { st.chars[up.name] = { cls: up.cls, level: up.level, when: when(line) }; st.char = up.name; continue; }
      let m = AREA.exec(line);
      if (m) { st.areaLevel = +m[1]; st.areaId = m[2]; continue; }
      m = SCENE.exec(line);
      if (m && m[1] !== '(null)') { st.zone = m[1]; st.zoneWhen = when(line); }
    }
  }
  // no level up in the last 8 MB (a high level takes days, and the overlay then showed the guide's first step to a level 96, 26 Dec
  // 2026): the log is looked through backwards for the last ones, 256 MB at most, by the start of such a line only. name: until that
  // character's last one (27 Dec 2026: the one picked in the overlay gave way to a party member at the next start of the program)
  function older(fd, end, name) {
    const SIZE = 8 << 20, MARK = Buffer.from('] : '), buf = Buffer.alloc(SIZE + 1024), stop = Math.max(0, end - (256 << 20));
    for (let to = end; to > stop && !(name ? st.chars[name] : st.char); to -= SIZE) {
      const at = Math.max(0, to - SIZE), n = fs.readSync(fd, buf, 0, Math.min(end, to + 1024) - at, at), b = buf.subarray(0, n), got = {};      // (a little of the next piece: a line cut in two)
      let last = null;
      for (let i = b.indexOf(MARK), z; i >= 0 && (z = b.indexOf(10, i)) >= 0; i = b.indexOf(MARK, z)) {      // (a line with no end yet is not read)
        const a = b.lastIndexOf(10, i) + 1, line = b.toString('utf8', a, z).replace(/\r$/, ''), up = levelUp(line);
        if (up) { got[up.name] = { cls: up.cls, level: up.level, when: when(line) }; last = up.name; }
      }
      st.chars = { ...got, ...st.chars };                     // (the newer ones stand)
      if (!st.char) st.char = last;
    }
  }
  // the character asked for, when the log's end does not name it: looked for once
  function lookFor(name) {
    if (!name || !st.file || st.chars[name] || looked.has(name)) return;
    looked.add(name);
    const fd = fs.openSync(st.file, 'r');
    try { older(fd, fs.fstatSync(fd).size, name); } finally { fs.closeSync(fd); }
  }
  function read() {
    if (!st.file) {
      if (Math.abs(Date.now() - looked0) < 10000) return;                      // no log on this PC: some 40 places, so not every second
      st.file = find(chosen); pos = 0; rest = ''; decoder = new StringDecoder('utf8'); looked.clear();
      if (!st.file) { looked0 = Date.now(); return; }
    }
    let size;
    try { size = fs.statSync(st.file).size; } catch { st.file = null; return; }
    if (size < pos) { pos = 0; rest = ''; decoder = new StringDecoder('utf8'); }                   // the log was cleared (the game starts it again)
    if (size === pos) {
      // still for five minutes: the game may be writing to another folder's log since
      if (Math.abs(Date.now() - quiet) > 300000) { quiet = Date.now(); const f = find(chosen); if (f && f !== st.file) { st.file = f; looked.clear(); pos = 0; rest = ''; decoder = new StringDecoder('utf8'); } }
      return;
    }
    quiet = Date.now();
    // the first read takes the last 8 MB: enough for the last level ups and zone of a long log
    const from = pos === 0 && size > 8 << 20 ? size - (8 << 20) : 0;
    if (from) { pos = from; rest = ''; }
    const fd = fs.openSync(st.file, 'r');
    try {
      const buf = Buffer.alloc(Math.min(size - pos, 16 << 20));
      const n = fs.readSync(fd, buf, 0, buf.length, pos);
      pos += n;
      eat(decoder.write(buf.subarray(0, n)));
      if (from && !st.char) older(fd, from);
    } finally { fs.closeSync(fd); }
  }
  return {
    state(name) { try { read(); lookFor(name); } catch { /* the game has the file open: what was read before */ } const c = st.char && st.chars[st.char]; return { file: st.file, char: st.char, cls: c ? c.cls : null, level: c ? c.level : null, levelWhen: c ? c.when : null,
      zone: st.zone, areaLevel: st.areaLevel, areaId: st.areaId, zoneWhen: st.zoneWhen, chars: st.chars }; },
    choose(file) { chosen = file; looked0 = 0; st.file = null; st.chars = {}; st.char = null; st.zone = null; st.areaLevel = null; st.areaId = null; read(); },
    // (its first look as safe as the others: with the overlay on at the last close and a log that may not be read just then, the program had no window at all, 28 Dec 2026)
    start() { if (timer) return; const look = () => { try { read(); } catch { /* the game has the file open: next time */ } }; look(); timer = setInterval(look, every); },
    stop() { if (timer) clearInterval(timer); timer = null; },
    eat,                                                         // (for the test: lines straight in)
  };
}

module.exports = { reader, find, candidates, levelUp, LEVEL_UP, CLASS, AREA, SCENE };
