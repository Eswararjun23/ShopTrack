/* Canvas-based PDF report generator with Telugu, Hindi and ₹ support */
(function (root) {
  'use strict';

  const LABELS = {
    c: 'Credit given',
    p: 'Payment received',
    i: 'Income',
    e: 'Expense',
  };

  function rs(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN');
  }

  function buildPdfBlob({ periodLabel, dateStr, summaryText, entries, customerBalances }) {
    if (!root.jspdf || !root.jspdf.jsPDF) {
      throw new Error('PDF library is not loaded.');
    }

    const doc = new root.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const W = 1240;
    const H = 1754;
    canvas.width = W;
    canvas.height = H;

    let y = 0;
    let pages = 0;

    function flush() {
      if (pages > 0) doc.addPage();
      pages += 1;
      doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
    }

    function fresh() {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      // Subtle red margin line like the ShopTrack notebook
      ctx.fillStyle = '#d9626f';
      ctx.fillRect(58, 0, 3, H);
      // Faint horizontal ruled lines
      ctx.fillStyle = '#eef2f7';
      for (let ly = 80; ly < H; ly += 48) {
        ctx.fillRect(0, ly, W, 1);
      }
      ctx.fillStyle = '#17213a';
      y = 105;
    }

    function ensureSpace(heightNeeded) {
      if (y + heightNeeded > H - 80) {
        flush();
        fresh();
      }
    }

    function line(text, opts = {}) {
      const size = opts.size || 28;
      const weight = opts.weight || 400;
      const color = opts.color || '#17213a';
      const x = opts.x || 92;
      const maxW = opts.maxWidth || (W - x - 60);
      const lineGap = opts.gap || size * 1.65;

      ensureSpace(lineGap);
      ctx.font = `${weight} ${size}px "Anek Latin","Anek Telugu","Anek Devanagari",sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(String(text), x, y, maxW);
      y += lineGap;
    }

    fresh();
    line('ShopTrack Report', { size: 54, weight: 800, color: '#a81d2f', gap: 68 });
    line(`${periodLabel} • ${dateStr}`, { size: 28, weight: 600, color: '#5b657c', gap: 48 });

    // Summary box
    ctx.fillStyle = '#f8f9fc';
    ctx.strokeStyle = '#d5dcea';
    ctx.lineWidth = 2;
    ctx.fillRect(88, y - 10, W - 148, 72);
    ctx.strokeRect(88, y - 10, W - 148, 72);
    y += 36;
    line(summaryText, { size: 24, weight: 600, color: '#17213a', x: 106, maxWidth: W - 180, gap: 62 });

    // Entries section
    line('Entries', { size: 38, weight: 800, color: '#a81d2f', gap: 52 });
    if (!entries.length) {
      line('No entries for this period.', { size: 26, color: '#5b657c', gap: 46 });
    } else {
      for (const e of entries) {
        ensureSpace(46);
        ctx.font = '400 25px "Anek Latin","Anek Telugu","Anek Devanagari",sans-serif';
        ctx.fillStyle = '#5b657c';
        ctx.fillText(e.date, 92, y, 160);

        ctx.fillStyle = '#17213a';
        const label = LABELS[e.type] || e.type;
        const who = e.name ? `${label} — ${e.name}` : label;
        ctx.fillText(who, 270, y, 640);

        ctx.font = '700 26px "Anek Latin","Anek Telugu","Anek Devanagari",sans-serif';
        ctx.textAlign = 'right';
        ctx.fillStyle = e.type === 'e' ? '#a81d2f' : e.type === 'p' || e.type === 'i' ? '#176b45' : '#17213a';
        ctx.fillText(rs(e.amount), W - 70, y, 220);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#d5dcea';
        ctx.fillRect(92, y + 12, W - 162, 1);
        y += 46;
      }
    }

    y += 28;
    line('Customers Owe', { size: 38, weight: 800, color: '#a81d2f', gap: 52 });
    if (!customerBalances.length) {
      line('No customers added yet.', { size: 26, color: '#5b657c', gap: 46 });
    } else {
      for (const c of customerBalances) {
        ensureSpace(46);
        ctx.font = '600 26px "Anek Latin","Anek Telugu","Anek Devanagari",sans-serif';
        ctx.fillStyle = '#17213a';
        ctx.fillText(c.phone ? `${c.name}  (${c.phone})` : c.name, 92, y, 800);

        ctx.textAlign = 'right';
        ctx.fillStyle = c.due > 0 ? '#a81d2f' : '#176b45';
        ctx.fillText(rs(c.due), W - 70, y, 220);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#d5dcea';
        ctx.fillRect(92, y + 12, W - 162, 1);
        y += 46;
      }
    }

    flush();
    return doc.output('blob');
  }

  async function downloadPdfReport(opts) {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    const blob = buildPdfBlob(opts);
    const filename = `shoptrack-${opts.periodKey}-${opts.dateStr}.pdf`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return filename;
  }

  root.ShopTrackPDF = {
    buildPdfBlob,
    downloadPdfReport,
  };
})(typeof window !== 'undefined' ? window : globalThis);
