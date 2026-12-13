// セーブ（この端末のブラウザだけに残る。使えない環境ではセーブなしで動く）
import { State, migrate } from './logic';

const KEY = 'konbini-yuki-m0'; // 版が変わったら logic.ts の migrate で最初から

export function load(): State | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = migrate(JSON.parse(raw));
    if (!s) return null;
    s.events = [];
    return s;
  } catch {
    return null;
  }
}

export function save(s: State) {
  try {
    const { events: _e, ...rest } = s;
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    // 保存できない環境では何もしない
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 何もしない
  }
}

export function loadPref(name: string): string | null {
  try {
    return localStorage.getItem(KEY + ':' + name);
  } catch {
    return null;
  }
}

export function savePref(name: string, v: string) {
  try {
    localStorage.setItem(KEY + ':' + name, v);
  } catch {
    // 何もしない
  }
}
