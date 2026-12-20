/**
 * サンタのしのびあし — おめでとうカウンター
 * シート「おめでとう」
 *   B1：人数（おめでとうを押した人の数）
 *   B2：回数（おめでとうが押された合計）
 *   4行目から：名前を書いてくれた人の一覧（名前 / 押した回数 / 最後に押した日時）
 * 「初めて押した人かどうか」はゲーム側（ブラウザ）が覚えていて、初めてのときだけ first: true を送ってきます。
 * 使い方は README.md の「おめでとうカウンターを全員で共有する」を参照。
 */
const SHEET_NAME = 'おめでとう';
const LIST_HEADER_ROW = 4;

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.getRange('A1:B2').setValues([['人数', 0], ['回数', 0]]);
  }
  if (sh.getRange(LIST_HEADER_ROW, 1).getValue() !== '名前') {
    sh.getRange(LIST_HEADER_ROW, 1, 1, 3).setValues([['名前', '押した回数', '最後に押した日時']]).setFontWeight('bold');
  }
  return sh;
}

function read_(sh) {
  const v = sh.getRange('B1:B2').getValues();
  return { people: Number(v[0][0]) || 0, total: Number(v[1][0]) || 0 };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// 名前のそうじ（数式として動かないように、長さも制限）
function cleanName_(v) {
  let s = String(v || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

// 名前一覧に回数を足す（同じ名前なら同じ行）
function addName_(sh, name, times) {
  const first = LIST_HEADER_ROW + 1, last = sh.getLastRow();
  const now = new Date();
  if (last >= first) {
    const names = sh.getRange(first, 1, last - first + 1, 1).getDisplayValues();
    for (let i = 0; i < names.length; i++) {
      if (names[i][0] === name.replace(/^'/, '')) {
        const row = first + i, cell = sh.getRange(row, 2);
        cell.setValue((Number(cell.getValue()) || 0) + times);
        sh.getRange(row, 3).setValue(now);
        return;
      }
    }
  }
  sh.getRange(Math.max(last + 1, first), 1, 1, 3).setValues([[name, times, now]]);
}

// ブラウザでURLを開くと今の数が見られる
function doGet() {
  return json_(read_(getSheet_()));
}

// ゲームから「おめでとう」が届いたとき
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const times = Math.max(1, Math.min(50, parseInt(body.times, 10) || 1)); // 1回の送信は最大50回分
    const sh = getSheet_();
    const now = read_(sh);
    const next = { people: now.people + (body.first === true ? 1 : 0), total: now.total + times };
    sh.getRange('B1:B2').setValues([[next.people], [next.total]]);
    const name = cleanName_(body.name);
    if (name) addName_(sh, name, times);
    return json_(next);
  } finally {
    lock.releaseLock();
  }
}
