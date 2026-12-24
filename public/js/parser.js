/* Multilingual entry parser for English, Telugu and Hindi (including number words) */
(function (root) {
  'use strict';

  const DIGIT_MAP = {
    // Telugu digits 0-9
    '౦': '0', '౧': '1', '౨': '2', '౩': '3', '౪': '4',
    '౫': '5', '౬': '6', '౭': '7', '౮': '8', '౯': '9',
    // Devanagari digits 0-9
    '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
    '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  };

  function normalizeDigits(str) {
    return String(str || '').replace(/[౦-౯०-९]/g, (ch) => DIGIT_MAP[ch] || ch);
  }

  // Exact single-word number values across English, Telugu, Hindi + common transliterations
  const WORD_VALUES = new Map([
    // English units & teens
    ['zero', 0], ['one', 1], ['two', 2], ['three', 3], ['four', 4], ['five', 5],
    ['six', 6], ['seven', 7], ['eight', 8], ['nine', 9], ['ten', 10],
    ['eleven', 11], ['twelve', 12], ['thirteen', 13], ['fourteen', 14], ['fifteen', 15],
    ['sixteen', 16], ['seventeen', 17], ['eighteen', 18], ['nineteen', 19],
    // English tens
    ['twenty', 20], ['thirty', 30], ['forty', 40], ['fifty', 50],
    ['sixty', 60], ['seventy', 70], ['eighty', 80], ['ninety', 90],

    // Telugu units & teens
    ['సున్నా', 0], ['ఒకటి', 1], ['ఒక', 1], ['ఓ', 1],
    ['రెండు', 2], ['మూడు', 3], ['నాలుగు', 4], ['ఐదు', 5], ['అయిదు', 5],
    ['ఆరు', 6], ['ఏడు', 7], ['ఎనిమిది', 8], ['తొమ్మిది', 9],
    ['పది', 10], ['పదకొండు', 11], ['పన్నెండు', 12], ['పదమూడు', 13], ['పద్నాలుగు', 14],
    ['పదిహేను', 15], ['పదహారు', 16], ['పదిహేడు', 17], ['పద్దెనిమిది', 18], ['పంతొమ్మిది', 19],
    // Telugu tens
    ['ఇరవై', 20], ['ముప్పై', 30], ['నలభై', 40], ['నలబై', 40],
    ['యాభై', 50], ['యాబై', 50], ['అరవై', 60], ['డెబ్బై', 70],
    ['ఎనభై', 80], ['తొంభై', 90],
    // Telugu standalone scales/common forms
    ['నూరు', 100], ['వందా', 100], ['వంద', 100], ['రెండువందలు', 200],
    ['మూడువందలు', 300], ['నాలుగువందలు', 400], ['ఐదువందలు', 500],
    ['వెయ్యి', 1000], ['వెయ్', 1000],
    // Tenglish common words
    ['okati', 1], ['rendu', 2], ['moodu', 3], ['naalugu', 4], ['aidu', 5], ['aaru', 6],
    ['edu', 7], ['enimidi', 8], ['tommidi', 9], ['padi', 10],
    ['iravai', 20], ['muppai', 30], ['nalabhai', 40], ['yaabhai', 50], ['yabhai', 50],
    ['aravai', 60], ['debbai', 70], ['enabhai', 80], ['tombhai', 90],
    ['vandha', 100], ['vanda', 100], ['vandalu', 100], ['nooru', 100], ['veyyi', 1000],

    // Hindi units & teens
    ['शून्य', 0], ['एक', 1], ['दो', 2], ['तीन', 3], ['चार', 4],
    ['पांच', 5], ['पाँच', 5], ['छह', 6], ['छः', 6], ['छे', 6],
    ['सात', 7], ['आठ', 8], ['नौ', 9], ['दस', 10],
    ['ग्यारह', 11], ['बारह', 12], ['तेरह', 13], ['चौदह', 14], ['पंद्रह', 15], ['पन्द्रह', 15],
    ['सोलह', 16], ['सत्रह', 17], ['अठारह', 18], ['उन्नीस', 19],
    ['बीस', 20], ['पच्चीस', 25], ['तीस', 30], ['पैंतीस', 35], ['चालीस', 40],
    ['पैंतालीस', 45], ['पचास', 50], ['साठ', 60], ['सत्तर', 70], ['पचहत्तर', 75],
    ['अस्सी', 80], ['नब्बे', 90],
    // Hindi special fractions
    ['डेढ़', 1.5], ['डेढ', 1.5], ['ढाई', 2.5], ['अढ़ाई', 2.5], ['साढ़े', 0.5],
    // Hinglish common words
    ['ek', 1], ['do', 2], ['teen', 3], ['char', 4], ['chaar', 4],
    ['paanch', 5], ['panch', 5], ['chhe', 6], ['saat', 7], ['aath', 8], ['nau', 9],
    ['das', 10], ['bees', 20], ['pachis', 25], ['tees', 30], ['chalis', 40],
    ['pachas', 50], ['pachaas', 50], ['saath', 60], ['sattar', 70], ['assi', 80], ['nabbe', 90],
    ['sau', 100], ['hazaar', 1000], ['hajar', 1000], ['hazar', 1000],
  ]);

  const SCALE_WORDS = new Map([
    ['hundred', 100], ['hundreds', 100],
    ['thousand', 1000], ['thousands', 1000],
    ['lakh', 100000], ['lakhs', 100000], ['lac', 100000],
    // Telugu scales
    ['వంద', 100], ['వందల', 100], ['వందలు', 100], ['నూరు', 100], ['vandha', 100], ['vanda', 100], ['vandalu', 100],
    ['వెయ్యి', 1000], ['వేలు', 1000], ['వేల', 1000], ['వెయ్', 1000], ['veyyi', 1000], ['vela', 1000], ['velu', 1000],
    ['లక్ష', 100000], ['లక్షల', 100000], ['లక్షలు', 100000],
    // Hindi scales
    ['सौ', 100], ['sau', 100],
    ['हजार', 1000], ['हज़ार', 1000], ['hazaar', 1000], ['hazar', 1000],
    ['लाख', 100000], ['lakh', 100000],
  ]);

  const TYPE_PATTERNS = [
    ['p', /(?:\bpaid\b|\bpayment\b|\breceived\b|\bsettled\b|\bpay\b|జమా|కట్టారు|కట్టాడు|కట్టింది|చెల్లించ|చెల్లించారు|తిరిగి\s*ఇచ్చ|ఇచ్చారు|जमा|चुकाया|चुका|चुकाए|भुगतान|मिला|मिले|दिया|दिए|वापस|kattaru|kattadu|jama|chukaya|bhugtan)/i],
    ['e', /(?:\bexpense\b|\bexpenses\b|\bspent\b|\bspend\b|\bkharch\b|\bkharchu\b|\bcost\b|\bbill\b|ఖర్చు|ఖర్చులు|खर्च|खर्चा)/i],
    ['i', /(?:\bincome\b|\bsale\b|\bsales\b|\bearning\b|\baadayam\b|\baamdani\b|ఆదాయం|అమ్మకం|అమ్మకాలు|వసూలు|आमदनी|बिक्री|कमाई|सेल)/i],
    ['c', /(?:\bcredit\b|\budhaar\b|\budhar\b|\bdue\b|\bborrow\b|\bappu\b|\bbaaki\b|అప్పు|బాకీ|ఉధార్|ఉధారి|ఖాతాలో|उधार|बाकी|खाते\s*में)/i],
  ];

  // Clean currency / polite / filler tokens when extracting customer name
  const STOP_WORDS = new Set([
    'rupees', 'rupee', 'rs', 'inr', '₹', 'rp', 'paisa', 'paise', 'and',
    'to', 'from', 'for', 'the', 'of', 'in', 'on', 'at', 'by', 'is', 'was',
    'today', 'yesterday', 'account', 'khata', 'entry', 'cash', 'given', 'gave', 'took', 'take', 'added', 'add',
    // Telugu fillers
    'రూపాయలు', 'రూపాయిలు', 'రూపాయ', 'రూపాయి', 'రూ', 'గారు', 'కి', 'కు', 'నుండి', 'ఇవాళ', 'ఈరోజు', 'నిన్న', 'నాకు', 'నేను', 'రాసుకో', 'రాయండి', 'ఖాతా', 'మరియు',
    // Hindi fillers
    'रुपये', 'रुपए', 'रुपया', 'रुपैया', 'रु', 'जी', 'को', 'से', 'का', 'की', 'के', 'में', 'ने', 'आज', 'कल', 'खाता', 'लिख', 'लिखो', 'दें', 'दो', 'ले', 'लिए', 'हुआ', 'हुए', 'और',
  ]);

  function tokenize(text) {
    return normalizeDigits(text)
      .replace(/(\d),(?=\d)/g, '$1')
      .replace(/[,;:!?()\[\]{}"'“”‘’]/g, ' ')
      .replace(/₹/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }

  // Parse Telugu/Hindi/English number words + numeric tokens and record which indices were consumed
  function extractAmount(tokens) {
    let bestVal = 0;
    let bestIndices = [];

    // 1. Check for numeric + optional scale word (e.g. "5 hundred", "2 వేల", "500")
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i].toLowerCase().replace(/^\.+|\.+$/g, '');
      if (/^\d+(\.\d+)?$/.test(tok)) {
        let val = parseFloat(tok);
        const used = [i];
        if (i + 1 < tokens.length) {
          const next = tokens[i + 1].toLowerCase();
          if (SCALE_WORDS.has(next)) {
            val *= SCALE_WORDS.get(next);
            used.push(i + 1);
            // Handle trailing number like "2 thousand 500"
            if (i + 2 < tokens.length && /^\d+(\.\d+)?$/.test(tokens[i + 2])) {
              val += parseFloat(tokens[i + 2]);
              used.push(i + 2);
            }
          }
        }
        if (val > 0) {
          return { amount: val, usedIndices: used };
        }
      }
    }

    // 2. Scan consecutive number-word runs (supports "five hundred fifty", "ఐదు వందలు", "రెండు వందల యాభై", "पांच सौ", "डेढ़ सौ", "दो हज़ार पांच सौ")
    let i = 0;
    while (i < tokens.length) {
      const lower = tokens[i].toLowerCase();
      if (!WORD_VALUES.has(lower) && !SCALE_WORDS.has(lower)) {
        i++;
        continue;
      }

      let total = 0;
      let current = 0;
      const used = [];

      while (i < tokens.length) {
        const w = tokens[i].toLowerCase();
        if (w === 'and' || w === 'మరియు' || w === 'और') {
          if (i + 1 < tokens.length && (WORD_VALUES.has(tokens[i + 1].toLowerCase()) || SCALE_WORDS.has(tokens[i + 1].toLowerCase()))) {
            used.push(i);
            i++;
            continue;
          }
          break;
        }
        if (SCALE_WORDS.has(w)) {
          const scale = SCALE_WORDS.get(w);
          if (current === 0) current = 1;
          current *= scale;
          if (scale >= 1000) {
            total += current;
            current = 0;
          }
          used.push(i);
          i++;
        } else if (WORD_VALUES.has(w)) {
          const val = WORD_VALUES.get(w);
          if (val === 0.5 && i + 1 < tokens.length && SCALE_WORDS.has(tokens[i + 1].toLowerCase())) {
            // e.g. "साढ़े तीन सौ" -> handle next word + 0.5
            const nextVal = WORD_VALUES.get(tokens[i + 1].toLowerCase());
            if (nextVal !== undefined) {
              current += nextVal + 0.5;
              used.push(i, i + 1);
              i += 2;
              continue;
            }
          }
          current += val;
          used.push(i);
          i++;
        } else {
          break;
        }
      }

      const candidate = total + current;
      if (candidate > 0 && candidate > bestVal) {
        bestVal = candidate;
        bestIndices = used;
      }
    }

    return { amount: bestVal, usedIndices: bestIndices };
  }

  function detectType(text) {
    for (const [type, regex] of TYPE_PATTERNS) {
      if (regex.test(text)) return type;
    }
    return 'c'; // default to Credit given (matches prototype)
  }

  function stripTypeKeywords(str) {
    let out = str;
    for (const [, regex] of TYPE_PATTERNS) {
      out = out.replace(new RegExp(regex.source, 'gi'), ' ');
    }
    return out;
  }

  function parseEntry(rawText, existingCustomers = []) {
    const cleaned = normalizeDigits(String(rawText || '').trim());
    const type = detectType(cleaned);
    const tokens = tokenize(cleaned);
    const { amount, usedIndices } = extractAmount(tokens);
    const usedSet = new Set(usedIndices);

    // Check if an existing customer name appears directly in the transcript (longest match first)
    const lowerText = cleaned.toLowerCase();
    let matchedCustomer = '';
    const sortedCusts = [...existingCustomers]
      .map((c) => (typeof c === 'string' ? c : c?.name || ''))
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    for (const custName of sortedCusts) {
      const target = custName.toLowerCase();
      if (lowerText.includes(target)) {
        matchedCustomer = custName;
        break;
      }
    }

    // Fallback: take remaining non-number, non-keyword, non-stopword tokens
    let name = matchedCustomer;
    if (!name) {
      const remaining = [];
      for (let i = 0; i < tokens.length; i++) {
        if (usedSet.has(i)) continue;
        const tok = tokens[i];
        const low = tok.toLowerCase();
        if (STOP_WORDS.has(low)) continue;
        const stripped = stripTypeKeywords(tok).trim();
        if (!stripped) continue;
        if (STOP_WORDS.has(stripped.toLowerCase())) continue;
        remaining.push(stripped);
      }
      // Remove any Telugu/Hindi suffixes attached directly to a name? Keep it intact for user confirmation.
      name = remaining.slice(0, 2).join(' ').trim();
    }

    // Income / Expense usually don't need a name unless user explicitly gave one
    return {
      type,
      amount: amount > 0 ? Math.round(amount * 100) / 100 : 0,
      name,
    };
  }

  root.ShopTrackParser = {
    normalizeDigits,
    parseEntry,
    detectType,
    extractAmount,
    tokenize,
  };
})(typeof window !== 'undefined' ? window : globalThis);
