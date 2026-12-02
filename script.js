'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const fmt = n => Math.round(n).toLocaleString('ru-RU') + ' ₽';
const num = el => { const v = parseFloat(el.value); return Number.isFinite(v) ? v : NaN; };

const store = {
    get(key, fallback) {
        try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
        catch (e) { return fallback; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {  }
    }
};

function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([k, v]) => {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else node.setAttribute(k, v);
    });
    children.forEach(c => node.append(c));
    return node;
}

let toastTimer;
function toast(message, isError = false) {
    const t = $('#toast');
    t.textContent = message;
    t.classList.toggle('error', isError);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
    } catch (e) {
        const ta = el('textarea', { 'aria-hidden': 'true' });
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.append(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        ta.remove();
        if (!ok) { toast('Не удалось скопировать', true); return; }
    }
    toast('✓ Скопировано: ' + text);
}

(function initChrome() {
    const root = document.documentElement;
    const btn = $('#themeBtn');
    const sync = () => {
        const dark = root.getAttribute('data-theme') === 'dark';
        btn.textContent = dark ? '☀️' : '🌙';
        btn.setAttribute('aria-pressed', String(dark));
    };
    sync();
    btn.addEventListener('click', () => {
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        try { localStorage.setItem('mg-theme', next); } catch (e) {}
        sync();
    });

    $('#printBtn').addEventListener('click', () => window.print());

    const top = $('#toTop');
    addEventListener('scroll', () => top.classList.toggle('show', scrollY > 600), { passive: true });
    top.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));
})();

(function initChecklist() {
    const boxes = $$('#checklistList input[type="checkbox"]');
    const saved = new Set(store.get('mg-checklist', []));
    const total = boxes.length;

    function update(save) {
        let done = 0;
        boxes.forEach(b => {
            if (b.checked) done++;
            b.closest('.checklist-item').classList.toggle('checked', b.checked);
        });
        $('#progressText').textContent = `Выполнено: ${done} из ${total}`;
        $('#progressFill').style.width = (done / total * 100) + '%';
        $('#progressBar').setAttribute('aria-valuenow', done);
        $('#checklistDone').hidden = done !== total;
        if (save) store.set('mg-checklist', boxes.filter(b => b.checked).map(b => b.dataset.id));
    }

    boxes.forEach(b => {
        b.checked = saved.has(b.dataset.id);
        b.addEventListener('change', () => update(true));
    });
    $('#resetChecklist').addEventListener('click', () => {
        boxes.forEach(b => (b.checked = false));
        update(true);
    });
    update(false);
})();

(function initCalculator() {
    const form = $('#calcForm');
    const amountEl = $('#monthlyAmount');
    const mpEl = $('#marketplace');
    const freqEl = $('#frequency');
    const result = $('#calculatorResult');
    const errorEl = $('#calcError');
    const names = { ozon: 'Ozon Premium', wb: 'WB Кошелёк', yandex: 'Яндекс Плюс' };

    function params(mp) {
        const get = k => {
            const n = num($(`[data-mp="${mp}"][data-k="${k}"]`));
            return Number.isFinite(n) && n >= 0 ? n : 0;
        };
        return { sub: get('sub'), cb: Math.min(get('cb'), 100), del: get('del') };
    }

    function evaluate(mp, amount, freq) {
        const p = params(mp);
        const cashback = amount * p.cb / 100;
        const delivery = freq * p.del;
        const month = cashback + delivery - p.sub;
        let breakEven = 0;
        if (p.sub > 0) {
            const need = p.sub - delivery;
            breakEven = need <= 0 ? 0 : (p.cb > 0 ? Math.ceil(need / (p.cb / 100)) : Infinity);
        }
        return { ...p, cashback, delivery, month, year: month * 12, breakEven };
    }

    function validate(show) {
        const bad = [];
        const check = (input, cond) => { input.classList.toggle('field-error', show && !cond); if (!cond) bad.push(input); };
        check(amountEl, num(amountEl) > 0);
        check(mpEl, !!mpEl.value);
        check(freqEl, num(freqEl) >= 1);
        errorEl.textContent = show && bad.length ? 'Заполните все поля: сумма > 0, маркетплейс, не менее 1 заказа.' : '';
        return bad.length === 0;
    }

    function render() {
        const amount = num(amountEl), freq = Math.floor(num(freqEl)), mp = mpEl.value;
        const r = evaluate(mp, amount, freq);

        let verdict;
        if (r.month > 500) verdict = '✅ Подписка очень выгодна! Рекомендуем подключить.';
        else if (r.month > 0) verdict = '✔️ Подписка окупается, можно подключить.';
        else if (r.sub === 0) verdict = 'ℹ️ Программа бесплатна, но выгода при таких покупках небольшая.';
        else verdict = '❌ Подписка пока не окупается. Увеличьте объём покупок или выберите бесплатную программу.';

        result.replaceChildren();
        result.append(
            el('h3', { text: 'Результаты расчёта для ' + names[mp] }),
            el('p', {}, el('strong', { text: 'Стоимость подписки: ' }), `${fmt(r.sub)}/мес`),
            el('p', {}, el('strong', { text: `Кешбэк (${r.cb}%): ` }), `+${fmt(r.cashback)}`),
            el('p', {}, el('strong', { text: 'Экономия на доставке: ' }), `+${fmt(r.delivery)}`),
            el('hr'),
            el('p', { class: 'big' }, el('strong', { text: 'Ежемесячная выгода: ' }), fmt(r.month)),
            el('p', { class: 'big' }, el('strong', { text: 'Годовая выгода: ' }), fmt(r.year))
        );
        if (r.sub > 0) {
            const be = r.breakEven === Infinity ? 'не окупится (кешбэк 0%)'
                : r.breakEven === 0 ? 'подписка окупается за счёт одной доставки'
                : `от ${fmt(r.breakEven)} покупок в месяц`;
            result.append(el('p', {}, el('strong', { text: 'Точка безубыточности: ' }), be));
        }
        result.append(el('hr'), el('p', { class: 'verdict', text: verdict }));

        const all = Object.keys(names).map(k => ({ k, ...evaluate(k, amount, freq) }));
        const max = Math.max(...all.map(a => Math.abs(a.month)), 1);
        const bestKey = all.reduce((a, b) => (b.month > a.month ? b : a)).k;
        const bars = el('div', { class: 'bars' }, el('strong', { text: 'Сравнение программ (выгода в месяц):' }));
        all.forEach(a => {
            const fill = el('div', { class: 'bar-fill' + (a.month < 0 ? ' neg' : '') });
            fill.style.width = (Math.abs(a.month) / max * 100) + '%';
            bars.append(el('div', { class: 'bar-row' + (a.k === bestKey ? ' best' : '') },
                el('span', { text: names[a.k] }),
                el('div', { class: 'bar-track' }, fill),
                el('b', { text: fmt(a.month) })));
        });
        result.append(el('hr'), bars);
        result.classList.add('show');
    }

    form.addEventListener('submit', e => {
        e.preventDefault();
        if (validate(true)) render();
    });
    form.addEventListener('input', () => {
        if (validate(false)) render();
        else { result.classList.remove('show'); }
        [amountEl, mpEl, freqEl].forEach(i => i.classList.remove('field-error'));
        errorEl.textContent = '';
    });
})();

(function initCompare() {
    const rows = $$('#compareBody tr');
    const out = $('#compareResult');

    function update() {
        const data = rows.map(tr => {
            const [price, del, cb] = $$('input', tr).map(num);
            const ok = Number.isFinite(price) && price > 0;
            const total = ok ? price + (del || 0) - price * Math.min(cb || 0, 100) / 100 : null;
            return { tr, name: tr.dataset.row, total, ok };
        });
        const valid = data.filter(d => d.ok);
        const best = valid.length ? Math.min(...valid.map(d => d.total)) : null;

        data.forEach(d => {
            const cell = $('.total', d.tr);
            cell.replaceChildren();
            d.tr.classList.remove('is-best');
            if (!d.ok) { cell.textContent = '-'; return; }
            if (valid.length > 1 && d.total === best) {
                d.tr.classList.add('is-best');
                cell.append(el('span', { class: 'best-price', text: '★ ' + fmt(d.total) }));
            } else cell.textContent = fmt(d.total);
        });

        out.className = 'tool-result';
        out.replaceChildren();
        if (valid.length < 2) return;
        const worst = Math.max(...valid.map(d => d.total));
        const winner = valid.find(d => d.total === best);
        out.classList.add('ok');
        out.append(el('strong', { text: `Выгоднее всего: ${winner.name} - ${fmt(best)}. ` }),
            `Разница с самым дорогим вариантом: ${fmt(worst - best)} (${Math.round((worst - best) / worst * 100)}%).`);
    }
    $('#compareBody').addEventListener('input', update);
})();

(function initRealDiscount() {
    const oldEl = $('#rdOld'), newEl = $('#rdNew'), minEl = $('#rdMin'), out = $('#rdResult');
    function update() {
        const o = num(oldEl), n = num(newEl), m = num(minEl);
        out.className = 'tool-result';
        out.replaceChildren();
        if (!(o > 0) || !(n > 0)) return;

        const shown = Math.round((o - n) / o * 100);
        const lines = [el('p', {}, el('strong', { text: 'Заявленная скидка: ' }), `${shown}%`)];
        let cls = 'neutral';

        if (n > o) {
            lines.push(el('p', { text: '⚠️ Цена сейчас выше «старой» - это не скидка.' }));
            cls = 'bad';
        } else if (m > 0) {
            const real = Math.round((m - n) / m * 100);
            lines.push(el('p', {}, el('strong', { text: 'Относительно минимума за 90 дней: ' }),
                real > 0 ? `дешевле на ${real}%` : real < 0 ? `дороже на ${-real}%` : 'цена такая же'));
            if (n <= m) { lines.push(el('p', { text: '✅ Это лучшая цена за период - скидка настоящая.' })); cls = 'ok'; }
            else if ((n - m) / m <= 0.05) { lines.push(el('p', { text: '✔️ Цена почти на уровне минимума (в пределах 5%) - предложение нормальное.' })); cls = 'ok'; }
            else {
                lines.push(el('p', { text: `⚠️ Недавно товар стоил ${fmt(m)}. «Скидка» ${shown}% во многом нарисована - подождите или поищите ниже.` }));
                cls = 'bad';
            }
        } else {
            lines.push(el('p', { text: 'Введите минимальную цену из истории - тогда будет вердикт.' }));
        }
        out.classList.add(cls);
        lines.forEach(l => out.append(l));
    }
    [oldEl, newEl, minEl].forEach(i => i.addEventListener('input', update));
})();

(function initDelivery() {
    const cartEl = $('#dlCart'), thrEl = $('#dlThreshold'), costEl = $('#dlCost'), out = $('#dlResult');
    function update() {
        const cart = num(cartEl), thr = num(thrEl), cost = num(costEl);
        out.className = 'tool-result';
        out.replaceChildren();
        if (!(cart >= 0) || !(thr > 0) || !(cost >= 0)) return;

        if (cart >= thr) {
            out.classList.add('ok');
            out.textContent = '✅ Порог уже достигнут - доставка бесплатная, докупать ничего не нужно.';
            return;
        }
        const need = thr - cart;
        out.append(el('p', {}, el('strong', { text: 'До бесплатной доставки: ' }), fmt(need)));
        if (need > cost) {
            out.classList.add('bad');
            out.append(el('p', { text: `⚠️ Доплата ${fmt(need)} больше доставки ${fmt(cost)}. Если товар вам не нужен, вы переплатите ${fmt(need - cost)}. Лучше оплатить доставку.` }));
        } else {
            out.classList.add('ok');
            out.append(el('p', { text: `✔️ Доплата ${fmt(need)} не больше доставки ${fmt(cost)}. Если подберёте нужный товар на эту сумму - выгодно. Если не нужен - всё равно лишняя трата.` }));
        }
    }
    [cartEl, thrEl, costEl].forEach(i => i.addEventListener('input', update));
})();

(function initCalendar() {
    const year = 2027;
    $('#calYear').textContent = year;

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const DAY = 86400000;
    const mk = (md, y, end) => { const [m, d] = md.split('-').map(Number); return new Date(y, m - 1, d, end ? 23 : 0, end ? 59 : 0); };
    const events = $$('#calendarGrid .calendar-event').map(node => {
        const start = mk(node.dataset.start, year), end = mk(node.dataset.end, year, true);
        let status = 'soon';
        if (end < today) status = 'past';
        else if (start <= today) status = 'now';
        return { node, start, end, status, title: $('.calendar-title', node).textContent };
    });

    events.forEach(ev => {
        if (ev.node.dataset.approx) ev.node.append(el('p', { class: 'approx', text: '📌 Даты ориентировочные: следите за анонсами площадок' }));
        ev.node.classList.add(ev.status === 'soon' ? 'upcoming' : ev.status);
        const days = Math.ceil((ev.start - today) / DAY);
        const text = ev.status === 'past' ? 'Прошла' : ev.status === 'now' ? 'Идёт сейчас' : (days === 1 ? 'Завтра' : `Через ${days} дн.`);
        ev.node.append(el('span', { class: 'status-badge ' + (ev.status === 'past' ? '' : ev.status), text }));
        ev.days = days;
    });

    const nextBox = $('#nextEvent');
    const current = events.find(e => e.status === 'now');
    const upcoming = events.filter(e => e.status === 'soon').sort((a, b) => a.start - b.start)[0];
    let target = current || upcoming, nextYear = false;
    if (!target) { target = events.slice().sort((a, b) => a.start - b.start)[0]; nextYear = true; }

    let message, short, label;
    if (current) {
        message = `🔥 Прямо сейчас: ${target.title}`; short = '🔥'; label = 'распродажа идёт сейчас';
    } else {
        const start = nextYear ? new Date(target.start.getFullYear() + 1, target.start.getMonth(), target.start.getDate()) : target.start;
        const d = Math.ceil((start - today) / DAY);
        message = `⏰ Ближайшая распродажа: ${target.title} - через ${d} дн.`;
        short = String(d); label = 'дн. до ближайшей распродажи';
    }
    nextBox.replaceChildren(el('b', { text: message }));
    nextBox.hidden = false;
    $('#statNext').textContent = short;
    $('#statNextLabel').textContent = label;

    const chips = $$('#calFilters .chip');
    chips.forEach(chip => chip.addEventListener('click', () => {
        chips.forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
        const f = chip.dataset.filter;
        events.forEach(ev => { ev.node.hidden = !(f === 'all' || ev.node.dataset.tags.split(' ').includes(f)); });
    }));
})();

(function initPromo() {
    const grid = $('#promoGrid');
    let codes = store.get('mg-promos', []);
    if (!Array.isArray(codes)) codes = [];

    function render() {
        grid.replaceChildren();
        if (!codes.length) {
            grid.append(el('div', { class: 'empty', text: 'Пока пусто. Добавьте первый промокод выше.' }));
            return;
        }
        const today = new Date().toISOString().slice(0, 10);
        codes.forEach(c => {
            const expired = c.date && c.date < today;
            const codeBtn = el('button', { class: 'promocode-code', type: 'button', title: 'Нажмите, чтобы скопировать', text: c.code });
            codeBtn.addEventListener('click', () => copyText(c.code));
            const del = el('button', { class: 'btn danger', type: 'button', text: 'Удалить', 'aria-label': 'Удалить промокод ' + c.code });
            del.addEventListener('click', () => { codes = codes.filter(x => x.id !== c.id); store.set('mg-promos', codes); render(); });

            const details = el('div', { class: 'promocode-details' });
            if (c.note) details.append(el('div', { text: c.note }));
            if (c.date) {
                const [y, m, d] = c.date.split('-');
                details.append(el('div', { text: (expired ? '⌛ Истёк: ' : 'Действует до: ') + `${d}.${m}.${y}` }));
            }
            grid.append(el('div', { class: 'promocode-card' + (expired ? ' expired' : '') },
                el('strong', { text: c.mp }), codeBtn, details, el('div', { class: 'promo-actions' }, del)));
        });
    }

    $('#promoForm').addEventListener('submit', e => {
        e.preventDefault();
        const code = $('#pcCode').value.trim();
        if (!code) return;
        if (codes.some(c => c.code.toLowerCase() === code.toLowerCase() && c.mp === $('#pcMp').value)) {
            toast('Такой промокод уже есть', true); return;
        }
        codes.unshift({ id: Date.now() + Math.random(), mp: $('#pcMp').value, code, note: $('#pcNote').value.trim(), date: $('#pcDate').value });
        store.set('mg-promos', codes);
        e.target.reset();
        render();
        toast('✓ Промокод сохранён');
    });
    render();
})();

(function initGoals() {
    const wishList = $('#wishList'), saveList = $('#saveList');
    let wishes = store.get('mg-wishes', []);
    let savings = store.get('mg-savings', []);
    let goal = store.get('mg-save-goal', 60000);
    if (!Array.isArray(wishes)) wishes = [];
    if (!Array.isArray(savings)) savings = [];
    if (!(goal > 0)) goal = 60000;
    $('#saveGoal').value = goal;

    const saveAll = () => {
        store.set('mg-wishes', wishes);
        store.set('mg-savings', savings);
        store.set('mg-save-goal', goal);
    };

    function cooldownText(added) {
        const left = 24 * 3600000 - (Date.now() - added);
        if (left <= 0) return '✔️ 24 часа прошли, решение можно принимать осознанно';
        const total = Math.ceil(left / 60000), h = Math.floor(total / 60), m = total % 60;
        return `⏳ Правило 24 часов: подумайте ещё ${h} ч ${m} мин`;
    }

    function renderWishes() {
        wishList.replaceChildren();
        if (!wishes.length) {
            wishList.append(el('div', { class: 'empty', text: 'Список пуст. Добавьте товар, который хотите купить.' }));
            return;
        }
        wishes.forEach(w => {
            const reached = w.price <= w.target;
            const diff = w.price - w.target;
            const status = reached
                ? '✅ Цена достигла желаемой, можно покупать'
                : `Нужно снижение ещё на ${fmt(diff)} (${Math.round(diff / w.price * 100)}%)`;

            const upd = el('input', { type: 'number', min: '1', placeholder: 'Новая цена', 'aria-label': 'Новая цена для ' + w.name });
            const updBtn = el('button', { class: 'btn ghost', type: 'button', text: 'Обновить цену' });
            updBtn.addEventListener('click', () => {
                const v = parseFloat(upd.value);
                if (!(v > 0)) { toast('Введите цену больше нуля', true); return; }
                w.price = v;
                saveAll();
                renderWishes();
            });
            const buy = el('button', { class: 'btn', type: 'button', text: 'Куплено' });
            buy.addEventListener('click', () => {
                const saved = Math.max(0, w.price0 - w.price);
                if (saved > 0) savings.unshift({ id: Date.now() + Math.random(), name: 'Покупка дешевле: ' + w.name, amount: saved });
                wishes = wishes.filter(x => x.id !== w.id);
                saveAll();
                renderWishes();
                renderSavings();
                toast(saved > 0 ? `✓ В копилку добавлено ${fmt(saved)}` : '✓ Покупка отмечена');
            });
            const del = el('button', { class: 'btn danger', type: 'button', text: 'Удалить', 'aria-label': 'Удалить ' + w.name });
            del.addEventListener('click', () => { wishes = wishes.filter(x => x.id !== w.id); saveAll(); renderWishes(); });

            wishList.append(el('div', { class: 'goal-card' + (reached ? ' reached' : '') },
                el('div', { class: 'goal-head' }, el('span', { text: w.name }), el('span', { text: fmt(w.price) })),
                el('div', { class: 'goal-meta', text: `${w.mp}, желаемая цена ${fmt(w.target)}` }),
                el('div', { text: status }),
                el('div', { class: 'goal-meta goal-cooldown', 'data-added': String(w.added), text: cooldownText(w.added) }),
                el('div', { class: 'goal-actions' }, upd, updBtn, buy, del)));
        });
    }

    function renderSavings() {
        const total = savings.reduce((s, x) => s + x.amount, 0);
        const pct = Math.min(100, Math.round(total / goal * 100));
        $('#saveText').textContent = `Сэкономлено: ${fmt(total)} из ${fmt(goal)} (${pct}%)`;
        $('#saveFill').style.width = pct + '%';
        $('#saveBar').setAttribute('aria-valuenow', pct);
        saveList.replaceChildren();
        if (!savings.length) {
            saveList.append(el('div', { class: 'empty', text: 'Записей пока нет.' }));
            return;
        }
        savings.forEach(s => {
            const del = el('button', { class: 'btn danger', type: 'button', text: 'Удалить', 'aria-label': 'Удалить запись ' + s.name });
            del.addEventListener('click', () => { savings = savings.filter(x => x.id !== s.id); saveAll(); renderSavings(); });
            saveList.append(el('div', { class: 'goal-card' },
                el('div', { class: 'goal-head' }, el('span', { text: s.name }), el('span', { text: '+' + fmt(s.amount) })),
                el('div', { class: 'goal-actions' }, del)));
        });
    }

    $('#wishForm').addEventListener('submit', e => {
        e.preventDefault();
        const price = parseFloat($('#wPrice').value), target = parseFloat($('#wTarget').value);
        if (!(price > 0) || !(target > 0)) return;
        wishes.unshift({ id: Date.now() + Math.random(), name: $('#wName').value.trim(), mp: $('#wMp').value, price, price0: price, target, added: Date.now() });
        saveAll();
        e.target.reset();
        renderWishes();
        toast('✓ Товар добавлен');
    });

    $('#saveForm').addEventListener('submit', e => {
        e.preventDefault();
        const amount = parseFloat($('#sAmount').value);
        if (!(amount > 0)) return;
        savings.unshift({ id: Date.now() + Math.random(), name: $('#sName').value.trim(), amount });
        saveAll();
        e.target.reset();
        renderSavings();
        toast('✓ Записано в копилку');
    });

    $('#saveGoal').addEventListener('input', e => {
        const v = parseFloat(e.target.value);
        if (v > 0) { goal = v; saveAll(); renderSavings(); }
    });

    renderWishes();
    renderSavings();
    setInterval(() => $$('.goal-cooldown').forEach(n => { n.textContent = cooldownText(Number(n.dataset.added)); }), 60000);
})();

(function initQuiz() {
    const POOL = [
        { q: 'Что советует «правило 24 часов»?', ok: 'Отложить импульсивную покупку на сутки и обдумать', bad: ['Покупать сразу, пока товар в наличии', 'Ждать ровно сутки до распродажи', 'Сравнивать цены только раз в сутки'], e: 'Сутки на раздумье отсекают импульсивные покупки, часто желание пропадает само.' },
        { q: 'Какой минимум для продавца рекомендует чек-лист?', ok: '4.5 звезды и не менее 50 отзывов', bad: ['3.0 звезды и 5 отзывов', '4.0 звезды и 10 отзывов', 'Рейтинг не важен, если цена низкая'], e: 'Рейтинг от 4.5 и от 50 отзывов - признак надёжного продавца.' },
        { q: 'Как понять, что скидка настоящая?', ok: 'Посмотреть историю цен товара', bad: ['Доверять размеру зачёркнутой цены', 'Смотреть на яркость плашки «Хит»', 'Спросить в чате поддержки'], e: '«Старая» цена нередко завышена. Только история цен показывает реальную экономию.' },
        { q: 'Для бесплатной доставки (вместо 150 ₽) вы докупаете ненужный товар на 350 ₽. Итог?', ok: 'Переплата 200 ₽', bad: ['Экономия 150 ₽', 'Ничего не изменилось', 'Экономия 350 ₽'], e: '350 - 150 = 200 ₽ лишних трат. Считайте реальную выгоду.' },
        { q: 'Когда лучше покупать зимнюю одежду?', ok: 'В апреле-мае, в межсезонье', bad: ['В ноябре, когда выпал снег', 'Накануне 8 марта', 'В декабре перед Новым годом'], e: 'В межсезонье скидки на зимние коллекции достигают 80%.' },
        { q: 'Сколько отзывов нужно прочитать перед покупкой по чек-листу?', ok: 'Не менее 10, включая негативные', bad: ['Только самый первый', 'Достаточно одного положительного', 'Читать отзывы не обязательно'], e: 'Негативные отзывы показывают реальные минусы товара.' },
        { q: 'Что нужно сделать перед переходом на маркетплейс, чтобы получить возврат части денег?', ok: 'Активировать кешбэк-сервис', bad: ['Очистить корзину', 'Выключить уведомления', 'Удалить историю просмотров'], e: 'Кешбэк-сервис нужно включить до перехода на площадку, иначе покупка не засчитается.' },
        { q: 'Что такое «Корзина ожидания»?', ok: 'Положить товар в корзину и не покупать 3-7 дней', bad: ['Купить товар и сразу вернуть', 'Оплатить заказ в последний день акции', 'Заказать сразу несколько одинаковых товаров'], e: 'Иногда система сама предлагает скидку или присылает промокод.' },
        { q: 'Когда проходит распродажа «11.11»?', ok: '11 ноября', bad: ['1 сентября', '8 марта', '23 февраля'], e: '11 ноября, День холостяка, одна из крупнейших распродаж года.' },
        { q: 'Какой период календаря подходит для покупки школьных товаров?', ok: 'Около 1 сентября', bad: ['Около 8 марта', 'В середине января', '11 ноября'], e: 'К 1 сентября скидки на канцтовары и рюкзаки доходят до 50%.' },
        { q: 'Когда лучше всего покупать косметику и парфюмерию?', ok: '1-8 марта', bad: ['14-23 февраля', 'В конце мая', 'В середине июля'], e: 'К 8 марта на косметику самые высокие скидки года.' },
        { q: 'Что делать, если видите «Осталось 2 штуки!»?', ok: 'Не поддаваться давлению и проверить цену в других местах', bad: ['Покупать немедленно', 'Купить сразу пять штук', 'Отказаться от покупки навсегда'], e: 'Искусственный дефицит часто нужен, чтобы вы поспешили. Товар обычно появляется снова.' },
        { q: 'Когда платная подписка маркетплейса обычно окупается?', ok: 'При покупках от 10 000-12 000 ₽ в месяц', bad: ['При покупках от 500 ₽ в месяц', 'Всегда, при любых тратах', 'Никогда не окупается'], e: 'При маленьких тратах стоимость подписки выше выгоды.' },
        { q: 'Что выгоднее всего делать с банковским кешбэком?', ok: 'Комбинировать его с кешбэк-сервисами', bad: ['Не использовать вообще', 'Тратить только на доставку', 'Отключать перед покупкой'], e: 'Суммарный возврат от банка и сервиса может быть заметно больше.' },
        { q: 'Где часто бывают эксклюзивные промокоды и цены ниже на 2-5%?', ok: 'В мобильном приложении маркетплейса', bad: ['В почтовых рассылках без регистрации', 'Только в офлайн-магазинах', 'На форумах с отзывами'], e: 'Приложения нередко дают отдельные цены и специальные предложения.' },
        { q: 'Какие площадки охватывает руководство?', ok: 'Ozon, Wildberries, Yandex Market, Avito', bad: ['Только Ozon и Wildberries', 'Только Avito', 'Aliexpress и Amazon'], e: 'В руководстве сравниваются четыре площадки.' },
        { q: 'Что нужно учесть при расчёте итоговой стоимости покупки?', ok: 'Стоимость доставки', bad: ['Цвет упаковки', 'Время суток заказа', 'Количество фото в карточке'], e: 'Доставка может заметно менять итоговую цену.' },
        { q: 'Товар стоит 5000 ₽ (старая цена), сейчас 3500 ₽, а недавно стоил 3000 ₽. Как оценить скидку?', ok: 'Скидка нарисована: недавно товар был дешевле', bad: ['Скидка 30% - это лучшая цена', 'Нужно покупать срочно', 'Цена не имеет значения'], e: 'Сравнивать нужно с реальной минимальной ценой, а не с зачёркнутой.' },
        { q: 'Когда в декабре лучше покупать подарки?', ok: 'В начале месяца', bad: ['В последнюю неделю', 'После 31 декабря', 'Строго 30 декабря'], e: 'К концу месяца цены нередко растут.' },
        { q: 'Что стоит сделать заранее, чтобы использовать крупную распродажу?', ok: 'Добавить товары в избранное и ждать скидок', bad: ['Купить всё по полной цене заранее', 'Удалить приложение', 'Отключить кешбэк'], e: 'Так вы отследите изменение цены и не упустите момент.' }
    ];
    const QUIZ_LEN = 5;
    const box = $('#quizBox');
    let questions = [], i = 0, score = 0;

    function shuffle(arr) {
        const a = arr.slice();
        for (let n = a.length - 1; n > 0; n--) {
            const k = Math.floor(Math.random() * (n + 1));
            [a[n], a[k]] = [a[k], a[n]];
        }
        return a;
    }

    function newRound() {
        questions = shuffle(POOL).slice(0, QUIZ_LEN).map(p => {
            const options = shuffle([p.ok, ...p.bad]);
            return { q: p.q, a: options, c: options.indexOf(p.ok), e: p.e };
        });
        i = 0;
        score = 0;
        showQuestion();
    }

    function showQuestion() {
        const item = questions[i];
        box.replaceChildren(
            el('div', { class: 'quiz-meta' }, el('span', { text: `Вопрос ${i + 1} из ${questions.length}` }), el('span', { text: `Баллы: ${score}` })),
            el('div', { class: 'quiz-q', text: item.q })
        );
        const list = el('div', { class: 'quiz-options' });
        const explain = el('div', { class: 'quiz-explain', 'aria-live': 'polite' });
        item.a.forEach((text, idx) => {
            const b = el('button', { class: 'quiz-option', type: 'button', text });
            b.addEventListener('click', () => {
                const buttons = $$('.quiz-option', list);
                buttons.forEach((x, n) => { x.disabled = true; if (n === item.c) x.classList.add('correct'); });
                if (idx === item.c) score++; else b.classList.add('wrong');
                explain.append(el('div', { class: idx === item.c ? 'success-box' : 'warning-box' },
                    el('strong', { text: idx === item.c ? 'Верно! ' : 'Не совсем. ' }), item.e));
                const last = i === questions.length - 1;
                const next = el('button', { class: 'btn', type: 'button', text: last ? 'Показать результат' : 'Дальше →' });
                next.addEventListener('click', () => { if (last) showResult(); else { i++; showQuestion(); } });
                explain.append(next);
                next.focus();
            });
            list.append(b);
        });
        box.append(list, explain);
    }

    function showResult() {
        const pct = score / questions.length;
        const title = pct === 1 ? '🏆 Эксперт по экономии!' : pct >= 0.6 ? '👍 Хороший результат!' : '📚 Перечитайте руководство и попробуйте ещё раз';
        const best = store.get('mg-quiz-best', 0);
        if (score > best) store.set('mg-quiz-best', score);
        const again = el('button', { class: 'btn', type: 'button', text: 'Пройти заново (новые вопросы)' });
        again.addEventListener('click', newRound);
        box.replaceChildren(
            el('div', { class: 'quiz-q', text: `Ваш результат: ${score} из ${questions.length}` }),
            el('p', { class: 'lead', text: title }),
            el('p', { class: 'lead', text: `Лучший результат на этом устройстве: ${Math.max(best, score)} из ${QUIZ_LEN}` }),
            again
        );
    }
    newRound();
})();

(function initNav() {
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
        const target = document.querySelector(a.getAttribute('href'));
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        history.replaceState(null, '', a.getAttribute('href'));
    }));

    if (!('IntersectionObserver' in window)) { $$('.reveal').forEach(s => s.classList.add('visible')); return; }

    const reveal = new IntersectionObserver(entries => entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('visible'); reveal.unobserve(en.target); }
    }), { threshold: 0.05, rootMargin: '0px 0px -30px 0px' });
    $$('.reveal').forEach(s => reveal.observe(s));

    const links = new Map($$('nav a').map(a => [a.getAttribute('href').slice(1), a]));
    const spy = new IntersectionObserver(entries => entries.forEach(en => {
        const link = links.get(en.target.id);
        if (link && en.isIntersecting) {
            links.forEach(l => l.classList.remove('active'));
            link.classList.add('active');
        }
    }), { rootMargin: '-35% 0px -60% 0px' });
    links.forEach((_, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
})();
