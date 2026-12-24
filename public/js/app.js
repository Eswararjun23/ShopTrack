/* ShopTrack main UI controller */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const DB = window.ShopTrackDB;
  const Parser = window.ShopTrackParser;
  const PDF = window.ShopTrackPDF;
  const voice = window.ShopTrackVoice.createVoiceController();

  const LABELS = {
    c: 'Credit given',
    p: 'Payment received',
    i: 'Income',
    e: 'Expense',
  };

  const PERIOD_LABELS = {
    d: 'Daily',
    w: 'Weekly (last 7 days)',
    m: 'Monthly',
  };

  const LANG_PLACEHOLDERS = {
    'en-IN': 'arjun credit 500',
    'te-IN': 'అర్జున్ అప్పు 500',
    'hi-IN': 'अर्जुन उधार 500',
  };

  const dayStr = (d = new Date()) => d.toLocaleDateString('en-CA');
  const rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

  const state = {
    customers: [],
    entries: [],
    period: 'd',
    lang: 'en-IN',
    editingEntryId: null,
    editingCustomerId: null,
    pendingRestore: null,
    deferredInstall: null,
  };

  function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null && text !== '') node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function setMsg(id, text, kind = '') {
    const node = $(id);
    node.textContent = text;
    node.className = kind;
  }

  function sumByType(list, type) {
    return list.filter((e) => e.type === type).reduce((acc, e) => acc + Number(e.amount || 0), 0);
  }

  function entriesForPeriod() {
    const now = new Date();
    const today = dayStr(now);
    const weekAgo = dayStr(new Date(now.getTime() - 6 * 864e5));
    const monthPrefix = today.slice(0, 7);

    return state.entries.filter((e) => {
      if (state.period === 'd') return e.date === today;
      if (state.period === 'w') return e.date >= weekAgo && e.date <= today;
      return e.date.slice(0, 7) === monthPrefix;
    });
  }

  function customerDue(key) {
    const own = state.entries.filter((e) => (e.customerKey || DB.normKey(e.name)) === key);
    return sumByType(own, 'c') - sumByType(own, 'p');
  }

  function formatReminderPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.length === 10 ? '91' + digits : digits;
  }

  function pressGroup(boxId, activeBtn) {
    [...$(boxId).children].forEach((b) => {
      if (b.tagName === 'BUTTON') {
        b.setAttribute('aria-pressed', String(b === activeBtn));
      }
    });
  }

  function openEntryForm({ type = 'c', name = '', amount = '', date = dayStr(), id = null }, message) {
    state.editingEntryId = id;
    $('ft').value = type;
    $('fn').value = name;
    $('fa').value = amount ? String(amount) : '';
    $('fd').value = date || dayStr();
    $('ok').textContent = id ? 'Update entry' : 'Save entry';
    $('form').hidden = false;
    setMsg('msg', message || 'Check the details, change anything wrong, then save.');
    $('fa').focus();
  }

  function closeEntryForm(clearMsg = false) {
    state.editingEntryId = null;
    $('form').hidden = true;
    if (clearMsg) setMsg('msg', '');
  }

  function renderSuggestions() {
    $('custSuggestions').replaceChildren(
      ...state.customers.map((c) => {
        const opt = document.createElement('option');
        opt.value = c.name;
        return opt;
      })
    );
  }

  function renderStats() {
    const today = dayStr();
    const todayEntries = state.entries.filter((e) => e.date === today);
    const totalOwe = sumByType(state.entries, 'c') - sumByType(state.entries, 'p');

    const cards = [
      ['Income today', sumByType(todayEntries, 'i'), ''],
      ['Expenses today', sumByType(todayEntries, 'e'), ''],
      ['Customers owe', totalOwe, totalOwe > 0 ? 'amt-due' : ''],
    ];

    $('stats').replaceChildren(
      ...cards.map(([label, val, cls]) => {
        const box = el('div');
        box.append(el('span', label), el('b', rs(val), cls));
        return box;
      })
    );
  }

  function renderCustomers() {
    if (!state.customers.length) {
      $('cust').replaceChildren(el('li', 'No customers yet. Add one above or save a credit entry.', 'empty-note'));
      return;
    }

    const items = state.customers.map((c) => {
      const li = el('li');
      const due = customerDue(c.key);
      const who = el('div', '', 'meta');
      who.append(el('strong', c.name), el('br'), el('strong', rs(due), due > 0 ? 'amt-due' : 'amt-in'));
      if (c.phone) who.append(el('small', '  ' + c.phone));
      li.append(who);

      const actions = el('div', '', 'actions');
      const editBtn = el('button', 'Edit', 'sm');
      editBtn.type = 'button';
      editBtn.onclick = () => {
        state.editingCustomerId = state.editingCustomerId === c.id ? null : c.id;
        renderCustomers();
      };
      actions.append(editBtn);

      if (due > 0) {
        const msg = encodeURIComponent(
          `Namaste ${c.name}, ${rs(due)} is pending at our shop. Please pay when you can.`
        );
        const full = formatReminderPhone(c.phone);

        const wa = el('a', 'WhatsApp', 'b g sm');
        wa.href = `https://wa.me/${full}?text=${msg}`;
        wa.target = '_blank';
        wa.rel = 'noopener noreferrer';

        const sms = el('a', 'SMS', 'b sm');
        sms.href = `sms:${full ? '+' + full : ''}?body=${msg}`;

        actions.append(wa, sms);
      }

      li.append(actions);

      if (state.editingCustomerId === c.id) {
        const form = el('div', '', 'row panel edit-box');
        const nameLabel = el('label', 'Name');
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.value = c.name;
        nameLabel.append(nameInput);

        const phoneLabel = el('label', 'Phone');
        const phoneInput = document.createElement('input');
        phoneInput.type = 'tel';
        phoneInput.inputMode = 'tel';
        phoneInput.value = c.phone || '';
        phoneLabel.append(phoneInput);

        const saveBtn = el('button', 'Save', 'g sm');
        saveBtn.type = 'button';
        saveBtn.onclick = async () => {
          try {
            await DB.updateCustomer(c.id, nameInput.value, phoneInput.value);
            state.editingCustomerId = null;
            setMsg('custmsg', 'Customer updated.', 'ok-text');
            await reloadData();
          } catch (err) {
            setMsg('custmsg', err.message || 'Could not update customer.', 'err');
          }
        };

        const cancelBtn = el('button', 'Cancel', 'sm');
        cancelBtn.type = 'button';
        cancelBtn.onclick = () => {
          state.editingCustomerId = null;
          renderCustomers();
        };

        const btnRow = el('div', '', 'row');
        btnRow.style.width = '100%';
        btnRow.append(saveBtn, cancelBtn);
        form.append(nameLabel, phoneLabel, btnRow);
        li.append(form);
      }

      return li;
    });

    $('cust').replaceChildren(...items);
  }

  function renderEntries() {
    const filtered = entriesForPeriod();
    const totalOwe = sumByType(state.entries, 'c') - sumByType(state.entries, 'p');
    const profit = sumByType(filtered, 'i') - sumByType(filtered, 'e');
    const credit = sumByType(filtered, 'c');
    const paid = sumByType(filtered, 'p');

    $('sum').textContent = `Profit ${rs(profit)}, credit given ${rs(credit)}, payments received ${rs(paid)}, total owed now ${rs(totalOwe)}`;

    if (!filtered.length) {
      $('list').replaceChildren(el('li', 'No entries for this period. Add one above.', 'empty-note'));
      return;
    }

    const items = filtered.map((e) => {
      const li = el('li');
      const title = LABELS[e.type] + (e.name ? `, ${e.name}` : '');
      const meta = el('div', '', 'meta');
      meta.append(el('span', title), el('br'), el('small', e.date));

      const amtCls = e.type === 'e' ? 'amt-due' : e.type === 'p' || e.type === 'i' ? 'amt-in' : '';
      const amt = el('strong', rs(e.amount), amtCls);

      const actions = el('div', '', 'actions');
      const editBtn = el('button', 'Edit', 'sm');
      editBtn.type = 'button';
      editBtn.onclick = () => {
        openEntryForm(
          { id: e.id, type: e.type, name: e.name || '', amount: e.amount, date: e.date },
          'Edit the entry details and tap Update entry.'
        );
        $('form').scrollIntoView({ behavior: 'smooth', block: 'center' });
      };

      const delBtn = el('button', 'Delete', 'sm');
      delBtn.type = 'button';
      let resetTimer = null;
      delBtn.onclick = async () => {
        if (delBtn.dataset.sure) {
          clearTimeout(resetTimer);
          await DB.deleteEntry(e.id);
          if (state.editingEntryId === e.id) closeEntryForm(true);
          setMsg('msg', 'Entry deleted.');
          await reloadData();
        } else {
          delBtn.dataset.sure = '1';
          delBtn.textContent = 'Tap again to delete';
          delBtn.className = 'p sm';
          resetTimer = setTimeout(() => {
            delete delBtn.dataset.sure;
            delBtn.textContent = 'Delete';
            delBtn.className = 'sm';
          }, 5000);
        }
      };

      actions.append(editBtn, delBtn);
      li.append(meta, amt, actions);
      return li;
    });

    $('list').replaceChildren(...items);
  }

  function renderAll() {
    renderSuggestions();
    renderStats();
    renderCustomers();
    renderEntries();
  }

  async function reloadData() {
    const [customers, entries] = await Promise.all([DB.getAllCustomers(), DB.getAllEntries()]);
    state.customers = customers;
    state.entries = entries;
    renderAll();
  }

  function runCheck(fromVoice = false) {
    const raw = $('say').value.trim();
    const parsed = Parser.parseEntry(raw, state.customers);
    openEntryForm(
      {
        type: parsed.type,
        name: parsed.name,
        amount: parsed.amount || '',
        date: dayStr(),
      },
      fromVoice
        ? `Heard: “${raw}”. Check the details, change anything wrong, then save.`
        : 'Check the details, change anything wrong, then save.'
    );
  }

  function updateOnlineUI() {
    $('offlineBadge').hidden = navigator.onLine;
  }

  function setMicRecordingUI(active, label = 'Speak') {
    $('mic').classList.toggle('recording', active);
    $('mic').setAttribute('aria-pressed', String(active));
    $('micLabel').textContent = label;
  }

  // Event bindings
  $('check').onclick = () => runCheck(false);
  $('say').onkeydown = (e) => {
    if (e.key === 'Enter') runCheck(false);
  };
  $('say').oninput = () => {
    if (!state.editingEntryId) closeEntryForm(false);
  };
  $('no').onclick = () => closeEntryForm(true);

  $('ok').onclick = async () => {
    const type = $('ft').value;
    const name = DB.displayName($('fn').value);
    const amount = Number($('fa').value);
    const date = $('fd').value;

    if (!(amount > 0) || !date || ((type === 'c' || type === 'p') && !name)) {
      setMsg('msg', 'Add an amount and date, and a name for credit or payment.', 'err');
      return;
    }

    try {
      if (state.editingEntryId) {
        await DB.updateEntry(state.editingEntryId, { type, name, amount, date });
        setMsg('msg', 'Entry updated.', 'ok-text');
      } else {
        await DB.addEntry({ type, name, amount, date });
        $('say').value = '';
        setMsg('msg', 'Saved to your khata.', 'ok-text');
      }
      closeEntryForm(false);
      await reloadData();
    } catch (err) {
      setMsg('msg', err.message || 'Could not save entry.', 'err');
    }
  };

  $('add').onclick = async () => {
    const name = $('name').value.trim();
    const phone = $('phone').value.trim();
    if (!name) {
      $('name').focus();
      setMsg('custmsg', 'Enter a customer name first.', 'err');
      return;
    }
    try {
      await DB.upsertCustomer(name, phone);
      $('name').value = '';
      $('phone').value = '';
      setMsg('custmsg', 'Customer saved.', 'ok-text');
      await reloadData();
    } catch (err) {
      setMsg('custmsg', err.message || 'Could not save customer.', 'err');
    }
  };

  $('langs').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    state.lang = btn.dataset.l;
    pressGroup('langs', btn);
    $('say').placeholder = LANG_PLACEHOLDERS[state.lang] || 'arjun credit 500';
  };

  $('per').onclick = (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    state.period = btn.dataset.p;
    pressGroup('per', btn);
    renderEntries();
  };

  $('mic').onclick = async () => {
    if (voice.isRecording()) {
      voice.stop();
      setMicRecordingUI(false, 'Speak');
      return;
    }

    closeEntryForm(false);
    await voice.start({
      languageCode: state.lang,
      keyterms: state.customers.map((c) => c.name),
      onTick(sec) {
        setMicRecordingUI(true, `Stop (${sec}s)`);
      },
      onStatus(statusText) {
        setMsg('msg', statusText);
      },
      onTranscript(transcript) {
        setMicRecordingUI(false, 'Speak');
        $('say').value = transcript;
        runCheck(true); // ALWAYS opens confirmation form, NEVER auto-saves!
      },
      onError(errText) {
        setMicRecordingUI(false, 'Speak');
        setMsg('msg', errText, 'err');
        $('say').focus();
      },
    });
  };

  $('dl').onclick = async () => {
    setMsg('dlmsg', 'Creating PDF…');
    try {
      const filtered = entriesForPeriod();
      const customerBalances = state.customers.map((c) => ({
        name: c.name,
        phone: c.phone,
        due: customerDue(c.key),
      }));
      const filename = await PDF.downloadPdfReport({
        periodKey: state.period,
        periodLabel: PERIOD_LABELS[state.period],
        dateStr: dayStr(),
        summaryText: $('sum').textContent,
        entries: filtered,
        customerBalances,
      });
      setMsg('dlmsg', `Downloaded ${filename}`, 'ok-text');
    } catch (err) {
      setMsg('dlmsg', 'Could not create PDF. Try again.', 'err');
    }
  };

  // Backup export
  $('exportBtn').onclick = async () => {
    try {
      const data = await DB.exportBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const filename = `shoptrack-backup-${dayStr()}.json`;
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setMsg('bakmsg', `Backup saved (${data.customers.length} customers, ${data.entries.length} entries).`, 'ok-text');
    } catch {
      setMsg('bakmsg', 'Could not export backup.', 'err');
    }
  };

  // Backup restore (with confirmation)
  $('importFile').onchange = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      if (!payload || !Array.isArray(payload.customers) || !Array.isArray(payload.entries)) {
        throw new Error('This file is not a valid ShopTrack backup.');
      }
      state.pendingRestore = payload;
      $('restoreSummary').textContent = `Restore ${payload.customers.length} customers and ${payload.entries.length} entries? This replaces current data.`;
      $('restoreConfirm').hidden = false;
      setMsg('bakmsg', '');
    } catch (err) {
      state.pendingRestore = null;
      $('restoreConfirm').hidden = true;
      setMsg('bakmsg', err.message || 'Could not read backup file.', 'err');
    }
  };

  $('restoreYes').onclick = async () => {
    if (!state.pendingRestore) return;
    try {
      const result = await DB.restoreBackup(state.pendingRestore);
      state.pendingRestore = null;
      $('restoreConfirm').hidden = true;
      setMsg('bakmsg', `Restored ${result.customers} customers and ${result.entries} entries.`, 'ok-text');
      await reloadData();
    } catch (err) {
      setMsg('bakmsg', err.message || 'Restore failed.', 'err');
    }
  };

  $('restoreNo').onclick = () => {
    state.pendingRestore = null;
    $('restoreConfirm').hidden = true;
    setMsg('bakmsg', 'Restore cancelled.');
  };

  // PWA install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstall = e;
    $('installBtn').hidden = false;
  });

  $('installBtn').onclick = async () => {
    if (!state.deferredInstall) return;
    state.deferredInstall.prompt();
    await state.deferredInstall.userChoice;
    state.deferredInstall = null;
    $('installBtn').hidden = true;
  };

  window.addEventListener('online', updateOnlineUI);
  window.addEventListener('offline', updateOnlineUI);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  updateOnlineUI();
  reloadData().catch(() => {
    setMsg('msg', 'Could not open local database in this browser.', 'err');
  });
})();
