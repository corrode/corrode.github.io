(function (global) {
  'use strict';

  // A bounded teaching model. This is deliberately not a Rust interpreter.
  const DOCS = 'https://doc.rust-lang.org/std/iter/trait.Iterator.html#method.';
  const LIMITS = Object.freeze({ sourceItems: 24, stages: 8, outputs: 512, preview: 256, events: 12000 });
  const sources = [
    { id: 'numbers', label: 'Numbers', itemType: 'i32', defaultInput: '1, 2, 3, 4, 5, 6, 7, 8', placeholder: '1, 2, 3, 4, 5, 6, 7, 8' },
    { id: 'words', label: 'Words', itemType: '&str', defaultInput: 'rust, iterators, are, lazy', placeholder: 'rust, iterators, are, lazy' },
    { id: 'nested', label: 'Nested lists', itemType: 'Vec<i32>', defaultInput: '[[1, 2], [], [3, 4], [5]]', placeholder: '[[1, 2], [], [3, 4], [5]]' },
    { id: 'options', label: 'Options', itemType: 'Option<i32>', defaultInput: '[Some(1), None, Some(2), None, Some(3)]', placeholder: '[Some(1), None, Some(2)]' },
        { id: 'results', label: 'Results', itemType: 'Result<i32, &str>', defaultInput: '[Ok(1), Ok(2), Err("invalid"), Ok(4)]', placeholder: '[Ok(1), Err("invalid"), Ok(2)]' }
  ];
  const option = (value, label) => ({ value, label });
  const numberParam = (key, label, value, min = 0, max = 64) => ({ key, label, type: 'number', default: value, min, max });
  const predicateParams = (predicate = 'even', value = 5) => [
    { key: 'predicate', label: 'Keep / test', type: 'select', default: predicate, options: [option('even', 'is even'), option('odd', 'is odd'), option('positive', 'is positive'), option('gt', 'is greater than…'), option('lt', 'is less than…'), option('eq', 'equals…')] },
    numberParam('value', 'Threshold', value, -1000, 1000)
  ];
  const adapter = (id, name, category, summary, detail, signature, params = []) => ({ id, name, category, summary, detail, signature, params, docs: DOCS + id });
  const adapters = [
    adapter('map', 'map', 'Transform', 'Change each item.', 'The closure receives Item by value and returns the new item. The output type can change. Word length here counts Unicode scalar values with chars().count(), not bytes or grapheme clusters.', 'FnMut(Item) → B', [{ key: 'op', label: 'Transformation', type: 'select', default: 'double', options: [option('double', 'multiply by 2'), option('add_one', 'add 1'), option('square', 'square'), option('negate', 'negate'), option('abs', 'absolute value'), option('length', 'Unicode scalar count'), option('uppercase', 'uppercase'), option('trim', 'trim whitespace'), option('first', 'first tuple field'), option('second', 'second tuple field'), option('unwrap_or_default', 'replace None with 0'), option('is_some', 'is Some'), option('is_none', 'is None')] }]),
    adapter('filter', 'filter', 'Select', 'Keep items that pass a predicate.', 'The predicate borrows each item as &Item. Passing items retain their type and value; rejected items are consumed from the upstream iterator.', 'FnMut(&Item) → bool', predicateParams()),
    adapter('filter_map', 'filter_map', 'Transform', 'Filter and transform in one closure.', 'For numbers, this example keeps even values and halves them. For options, it yields each Some value and skips None. The closure receives Item, not &Item.', 'FnMut(Item) → Option<B>'),
    adapter('flat_map', 'flat_map', 'Transform', 'Turn each item into several items.', 'The closure returns something implementing IntoIterator. For numbers, this example yields [x, x * 2]. For options, it yields the value inside Some and skips None.', 'FnMut(Item) → IntoIterator'),
    adapter('flatten', 'flatten', 'Transform', 'Remove one level of iteration.', 'Each upstream item must implement IntoIterator. A Vec yields its elements; Some(x) yields x and None yields no items. Exactly one layer is removed.', 'Item: IntoIterator'),
    adapter('enumerate', 'enumerate', 'Combine', 'Attach a zero-based index.', 'Yields (usize, Item). The counter belongs to this position in the pipeline, so filtering before or after enumerate changes the visible indices.', 'Item → (usize, Item)'),
    adapter('take', 'take', 'Select', 'Yield at most n items.', 'Stops after n yielded items without requesting another upstream item. take(0) requests nothing. It does not necessarily exhaust the original source.', 'take(n: usize)', [numberParam('n', 'Items to take', 3)]),
    adapter('skip', 'skip', 'Select', 'Discard the first n items.', 'Consumes up to n upstream items, then yields the rest. The count applies to this position in the pipeline, after earlier adapters.', 'skip(n: usize)', [numberParam('n', 'Items to skip', 2)]),
    adapter('take_while', 'take_while', 'Select', 'Keep a passing prefix.', 'Stops permanently at the first false predicate. That first failing item was already pulled from upstream and is consumed without being yielded.', 'FnMut(&Item) → bool', predicateParams('lt', 6)),
    adapter('skip_while', 'skip_while', 'Select', 'Drop a passing prefix.', 'Tests and discards an initial prefix. Once an item fails the predicate, it yields that item and all later items without testing the predicate again.', 'FnMut(&Item) → bool', predicateParams('lt', 4)),
    adapter('step_by', 'step_by', 'Select', 'Visit every nth item.', 'Always yields the first available item, then advances by the step. Zero is invalid. The trace shows one legal next()-driven schedule; Rust may pull skipped inputs earlier.', 'step_by(step: usize)', [numberParam('step', 'Step size', 2, 1, 16)]),
    adapter('chain', 'chain', 'Combine', 'Append another iterator.', 'Yields all items from the first iterator, then all items from the second. Both iterators must yield the same Item type.', 'chain(other: IntoIterator<Item = Item>)', [{ key: 'values', label: 'Append numbers', type: 'text', default: '9, 10' }]),
    adapter('zip', 'zip', 'Combine', 'Pair items from two iterators.', 'Produces (left, right) and ends when either iterator ends. In a next()-driven traversal, the left side can be pulled once more when the right side is exhausted.', 'zip(other: IntoIterator)', [{ key: 'values', label: 'Pair with numbers', type: 'text', default: '10, 20, 30, 40' }]),
    adapter('scan', 'scan', 'Transform', 'Carry state between yielded items.', 'The closure receives &mut State and Item and returns Option<B>. This example yields every running sum. A general scan closure can return None to stop a traversal.', 'FnMut(&mut State, Item) → Option<B>', [numberParam('seed', 'Starting sum', 0, -1000, 1000)]),
    adapter('inspect', 'inspect', 'Observe', 'Observe items as they pass.', 'Runs a closure on &Item and then yields the original item unchanged. It is lazy: inspecting a pipeline that is never driven observes nothing.', 'FnMut(&Item) → ()')
  ];
  const consumer = (id, name, category, summary, detail, signature, params = [], receiver = 'self') => ({ id, name, category, summary, detail, signature, params, receiver, docs: DOCS + id });
  const consumers = [
    consumer('collect', 'collect', 'Collect', 'Build a collection or a String.', 'The destination implements FromIterator<Item>. Vec preserves order and duplicates; BTreeSet sorts and deduplicates. Collecting strings into String concatenates them without separators. Vec<Result<_, _>> keeps every result; Result<Vec<_>, _> stops at the first Err or returns Ok with all successful values.', 'collect::<B>() where B: FromIterator<Item>', [{ key: 'target', label: 'Destination', type: 'select', default: 'vec', options: [option('vec', 'Vec<_>'), option('btreeset', 'BTreeSet<_>'), option('string', 'String'), option('result', 'Result<Vec<_>, _>')] }]),
    consumer('sum', 'sum', 'Reduce', 'Add all items.', 'Consumes the iterator and combines its items through Sum. The numeric examples use zero for an empty iterator.', 'sum::<Item>()'),
    consumer('product', 'product', 'Reduce', 'Multiply all items.', 'Consumes the iterator and combines its items through Product. The numeric examples use one for an empty iterator.', 'product::<Item>()'),
    consumer('fold', 'fold', 'Reduce', 'Accumulate from an explicit seed.', 'The accumulator starts with the supplied initial value. The closure receives (Acc, Item) and returns Acc. The accumulator type may differ from Item. This example adds numbers.', 'fold(init, FnMut(Acc, Item) → Acc)', [numberParam('seed', 'Initial accumulator', 0, -1000, 1000)]),
    consumer('reduce', 'reduce', 'Reduce', 'Accumulate from the first item.', 'Uses the first item as the initial accumulator and combines the rest. Returns None on an empty iterator and Some(result) otherwise.', 'reduce(FnMut(Item, Item) → Item) → Option<Item>'),
    consumer('count', 'count', 'Reduce', 'Count yielded items.', 'Consumes the iterator and returns the number of items it yielded. This counts items reaching the terminal method, not source elements.', 'count() → usize'),
    consumer('any', 'any', 'Search', 'Does any item pass?', 'Short-circuits on the first true result. Borrows the iterator mutably and passes Item into the predicate; later items can remain available. An empty iterator returns false.', 'any(FnMut(Item) → bool) → bool', predicateParams('gt', 5), '&mut self'),
    consumer('all', 'all', 'Search', 'Do all items pass?', 'Short-circuits on the first false result. Borrows the iterator mutably and passes Item into the predicate. An empty iterator returns true.', 'all(FnMut(Item) → bool) → bool', predicateParams('positive', 0), '&mut self'),
    consumer('find', 'find', 'Search', 'Return the first matching item.', 'Borrows the iterator mutably. Its predicate receives &Item, while the result owns the matching Item inside Some. The match has been consumed; later items may remain.', 'find(FnMut(&Item) → bool) → Option<Item>', predicateParams(), '&mut self'),
    consumer('position', 'position', 'Search', 'Return the first matching index.', 'Receives Item by value and returns its zero-based position in this iterator, not the original source index. Item can itself be a reference. Borrows the iterator mutably and stops after the match.', 'position(FnMut(Item) → bool) → Option<usize>', predicateParams('gt', 5), '&mut self'),
    consumer('next', 'next', 'Pull', 'Request one item.', 'The required Iterator method. Mutably borrows the iterator and returns Some(Item) or None. One request may pull several upstream items through filtering adapters.', 'next(&mut self) → Option<Item>', [], '&mut self'),
    consumer('last', 'last', 'Reduce', 'Return the last item.', 'Consumes the iterator to its end and returns its last yielded item, or None if empty.', 'last(self) → Option<Item>'),
    consumer('min', 'min', 'Reduce', 'Return the smallest item.', 'Consumes the iterator using the Item type’s Ord implementation. Strings and sequences compare lexicographically; None sorts before Some. Empty input returns None.', 'min() → Option<Item> where Item: Ord'),
    consumer('max', 'max', 'Reduce', 'Return the largest item.', 'Consumes the iterator using the Item type’s Ord implementation. Strings and sequences compare lexicographically; None sorts before Some. Empty input returns None.', 'max() → Option<Item> where Item: Ord'),
    consumer('partition', 'partition', 'Collect', 'Split items into two collections.', 'Consumes the iterator. Items for which the borrowed-item predicate is true enter the first collection; the rest enter the second. Both Vecs preserve relative order.', 'partition(FnMut(&Item) → bool) → (B, B)', predicateParams()),
    consumer('for_each', 'for_each', 'Visit', 'Perform an action for each item.', 'Consumes every yielded item with a closure and returns (). This example prints each item; the trace shows each visit.', 'for_each(FnMut(Item) → ())')
  ];
  const adapterById = Object.fromEntries(adapters.map(d => [d.id, d]));
  const consumerById = Object.fromEntries(consumers.map(d => [d.id, d]));
  const isNumeric = type => type === 'i32' || type === 'usize';
  const isWord = type => type === '&str' || type === 'String';
  const clone = value => JSON.parse(JSON.stringify(value));

  class ModelError extends Error {
    constructor(message, stageIndex = -1, kind = 'configuration') {
      super(message); this.stageIndex = stageIndex; this.kind = kind;
    }
  }
  function splitTuple(type) {
    if (!type || type[0] !== '(' || type[type.length - 1] !== ')') return null;
    let depth = 0;
    for (let i = 1; i < type.length - 1; i++) {
      const ch = type[i];
      if (ch === '(' || ch === '<') depth++;
      if (ch === ')' || ch === '>') depth--;
      if (ch === ',' && depth === 0) return [type.slice(1, i).trim(), type.slice(i + 1, -1).trim()];
    }
    return null;
  }
  function innerType(type, wrapper) {
    return type.startsWith(wrapper + '<') && type.endsWith('>') ? type.slice(wrapper.length + 1, -1) : null;
  }
  function resultTypes(type) {
    const inner = innerType(type, 'Result');
    return inner ? splitTuple('(' + inner + ')') : null;
  }
  function checked(value, type, stageIndex) {
    if (!Number.isSafeInteger(value)) throw new ModelError('This calculation exceeds the simulator’s exact integer range. Rust may have a different target-dependent range.', stageIndex, 'range');
    if (type === 'i32' && (value < -2147483648 || value > 2147483647)) throw new ModelError('This calculation overflows i32. The simulator stops instead of assuming debug panics or release wrapping.', stageIndex, 'overflow');
    if (type === 'usize' && value < 0) throw new ModelError('usize cannot represent a negative value.', stageIndex, 'range');
    return value;
  }
  function intParam(raw, label, min, max, stageIndex) {
    if (raw === '' || raw === null || typeof raw === 'boolean') throw new ModelError(label + ' must be a whole number.', stageIndex);
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) throw new ModelError(label + ' must be a whole number from ' + min + ' to ' + max + '.', stageIndex);
    return n;
  }
  function numericList(raw, type = 'i32', stageIndex = -1) {
    let values;
    if (Array.isArray(raw)) values = raw;
    else {
      const text = String(raw ?? '').trim();
      if (!text) return [];
      if (text.startsWith('[')) {
        try { values = JSON.parse(text); } catch { throw new ModelError('Use comma-separated integers or a JSON array, for example 1, 2, 3.', stageIndex, 'input'); }
      } else {
        const parts = text.split(',').map(s => s.trim());
        if (parts.some(s => !/^[+-]?\d+$/.test(s))) throw new ModelError('Use whole numbers separated by commas; empty entries are not numbers.', stageIndex, 'input');
        values = parts.map(Number);
      }
    }
    if (!Array.isArray(values)) throw new ModelError('Expected an array of whole numbers.', stageIndex, 'input');
    if (values.length > LIMITS.sourceItems) throw new ModelError('Use at most ' + LIMITS.sourceItems + ' input items in this visual model.', stageIndex, 'limit');
    return values.map(n => {
      if (typeof n !== 'number' || !Number.isInteger(n)) throw new ModelError('Every number must be a whole integer.', stageIndex, 'input');
      return checked(n, type, stageIndex);
    });
  }
  function validateString(s) {
    if (typeof s !== 'string') throw new ModelError('Every word must be a string.', -1, 'input');
    if (Array.from(s).length > 64) throw new ModelError('Keep each word within 64 Unicode scalar values in this visual model.', -1, 'limit');
    for (const c of s) {
      const cp = c.codePointAt(0);
      if (cp >= 0xD800 && cp <= 0xDFFF) throw new ModelError('Rust strings cannot contain an unpaired Unicode surrogate.', -1, 'input');
    }
    return s;
  }
  function parseInput(input, sourceId = 'numbers') {
    if (typeof input === 'object' && !Array.isArray(input) && input !== null) {
      sourceId = input.kind || sourceId; input = input.input;
    }
    const source = sources.find(s => s.id === sourceId);
    if (!source) throw new ModelError('Choose a supported source type.', -1, 'input');
    const raw = String(input ?? source.defaultInput).trim();
    if (raw.length > 5000) throw new ModelError('This input is too long for the visual model.', -1, 'limit');
    if (sourceId === 'numbers') return numericList(raw);
    let values;
    if (sourceId === 'words') {
      if (raw.startsWith('[')) {
        try { values = JSON.parse(raw); } catch { throw new ModelError('Use comma-separated words or a JSON array of strings.', -1, 'input'); }
      } else values = raw ? raw.split(',').map(s => s.trim()) : [];
      if (!Array.isArray(values)) throw new ModelError('Expected an array of words.', -1, 'input');
      values = values.map(validateString);
    } else if (sourceId === 'results') {
      const invalid = () => new ModelError('Use Ok(number) or Err("message"), for example [Ok(1), Err("invalid"), Ok(2)]. Error messages use JSON string escapes.', -1, 'input');
      let items = raw;
      if (items.startsWith('[')) {
        if (!items.endsWith(']')) throw invalid();
        items = items.slice(1, -1).trim();
      }
      values = [];
      while (items) {
        const match = /^(?:Ok\(\s*([+-]?\d[\d_]*)\s*\)|Err\(\s*("(?:[^"\\\x00-\x1f]|\\.)*")\s*\))\s*(,|$)/.exec(items);
        if (!match) throw invalid();
        if (match[1] !== undefined) values.push({ Ok: numericList([Number(match[1].replace(/_/g, ''))])[0] });
        else {
          let text;
          try { text = JSON.parse(match[2]); } catch (_) { throw invalid(); }
          values.push({ Err: validateString(text) });
        }
        items = items.slice(match[0].length).trim();
      }
    } else if (sourceId === 'options') {
      const invalid = () => new ModelError('Use Some(number) or None, for example [Some(1), None, Some(2)].', -1, 'input');
      let items = raw;
      if (items.startsWith('[')) {
        if (!items.endsWith(']')) throw invalid();
        items = items.slice(1, -1).trim();
      }
      // Rust permits a trailing comma in an array literal.
      if (items.endsWith(',')) {
        items = items.slice(0, -1).trim();
        if (!items) throw invalid();
      }
      values = items ? items.split(',').map(item => {
        item = item.trim();
        if (item === 'None') return null;
        const some = /^Some\(\s*([+-]?\d[\d_]*)\s*\)$/.exec(item);
        if (!some) throw invalid();
        return numericList([Number(some[1].replace(/_/g, ''))])[0];
      }) : [];
    } else {
      try { values = raw ? JSON.parse(raw) : []; } catch { throw new ModelError('Use JSON nested arrays, for example [[1, 2], [], [3]].', -1, 'input'); }
      if (!Array.isArray(values)) throw new ModelError('Expected a JSON array.', -1, 'input');
      values = values.map(v => {
        if (!Array.isArray(v)) throw new ModelError('Every nested item must be an array of integers.', -1, 'input');
        return numericList(v);
      });
    }
    if (values.length > LIMITS.sourceItems) throw new ModelError('Use at most ' + LIMITS.sourceItems + ' input items in this visual model.', -1, 'limit');
    return values;
  }
  function getParams(id, itemType = 'i32', current = {}) {
    const def = adapterById[id] || consumerById[id];
    if (!def) return [];
    const params = clone(def.params);
    if (id === 'map') {
      const optionType = innerType(itemType, 'Option');
      const allowed = optionType ? [...(isNumeric(optionType) ? ['double', 'add_one', 'square', ...(optionType === 'i32' ? ['negate', 'abs'] : []), 'unwrap_or_default'] : []), 'is_some', 'is_none'] : isNumeric(itemType) ? (itemType === 'usize' ? ['double', 'add_one', 'square'] : ['double', 'add_one', 'square', 'negate', 'abs']) : isWord(itemType) ? ['length', 'uppercase', 'trim'] : splitTuple(itemType) ? ['first', 'second'] : [];
      params[0].options = params[0].options.filter(o => allowed.includes(o.value));
      params[0].default = allowed[0] || '';
      if (optionType) params[0].options.forEach(o => {
        if (['double', 'add_one', 'square', 'negate', 'abs'].includes(o.value)) o.label += ' inside Some';
      });
    }
    const predicate = params.find(p => p.key === 'predicate');
    if (predicate && !isNumeric(itemType)) {
      if (innerType(itemType, 'Option')) {
        predicate.options = [option('is_some', 'is Some'), option('is_none', 'is None')];
      } else if (resultTypes(itemType)) {
        predicate.options = [option('is_ok', 'is Ok'), option('is_err', 'is Err')];
      } else if (isWord(itemType) || innerType(itemType, 'Vec')) {
        predicate.options = [option('not_empty', 'is not empty'), option('empty', 'is empty')];
        if (isWord(itemType)) {
          predicate.options.push(option('contains', 'contains…'), option('starts_with', 'starts with…'), option('ends_with', 'ends with…'), option('text_eq', 'equals…'), option('chars_gt', 'Unicode scalar count greater than…'));
          params.push({ key: 'text', label: 'Text', type: 'text', default: 'r', hidden: !['contains', 'starts_with', 'ends_with', 'text_eq'].includes(current.predicate) });
        } else {
          predicate.options.push(option('len_gt', 'item count greater than…'));
        }
        params.find(p => p.key === 'value').min = 0;
      } else if (itemType === 'bool') {
        predicate.options = [option('is_true', 'is true'), option('is_false', 'is false')];
      } else {
        predicate.options = [];
      }
      predicate.default = predicate.options[0]?.value || '';
    }
    if (id === 'collect') {
      params[0].options = params[0].options.filter(o => (o.value !== 'string' || isWord(itemType)) && (o.value !== 'result' || resultTypes(itemType)));
      if (resultTypes(itemType)) params[0].options.find(o => o.value === 'vec').label = 'Vec<Result<_, _>>';
    }
    for (const p of params) if (p.type === 'number' && itemType === 'usize' && p.min < 0) p.min = 0;
    if (params.some(p => p.key === 'value')) {
      const pred = current.predicate ?? params.find(p => p.key === 'predicate').default;
      params.find(p => p.key === 'value').hidden = !['gt', 'lt', 'eq', 'chars_gt', 'len_gt'].includes(pred);
    }
    return params;
  }
  function predicateCompatibility(type) {
    const ok = getParams('filter', type).find(p => p.key === 'predicate').options.length > 0;
    return { ok, reason: ok ? '' : 'These predicate presets do not support Item = ' + type + '. Map to a supported item type first.' };
  }
  function canAdd(id, itemType = 'i32') {
    if (!adapterById[id]) return { ok: false, reason: 'Unknown adapter.' };
    if (id === 'map' && !(isNumeric(itemType) || isWord(itemType) || splitTuple(itemType) || innerType(itemType, 'Option'))) return { ok: false, reason: 'These map examples accept numbers, words, tuples, or options. Try flatten first.' };
    if (id === 'flatten' && !(innerType(itemType, 'Vec') || innerType(itemType, 'Option'))) return { ok: false, reason: 'flatten needs iterable items, such as Vec<i32> or Option<i32>.' };
    if (innerType(itemType, 'Option') && ['filter', 'filter_map', 'flat_map', 'take_while', 'skip_while'].includes(id)) return { ok: true, reason: '' };
    if (['filter', 'take_while', 'skip_while'].includes(id)) return predicateCompatibility(itemType);
    if (['filter_map', 'flat_map', 'scan', 'chain'].includes(id) && !isNumeric(itemType)) return { ok: false, reason: 'This example needs numeric items; current Item is ' + itemType + '.' };
    return { ok: true, reason: '' };
  }
  function canConsume(id, itemType = 'i32') {
    if (!consumerById[id]) return { ok: false, reason: 'Unknown terminal method.' };
    if (['any', 'all', 'find', 'position', 'partition'].includes(id)) return predicateCompatibility(itemType);
    if (['sum', 'product', 'fold', 'reduce'].includes(id) && !isNumeric(itemType)) return { ok: false, reason: 'This example needs numeric items; current Item is ' + itemType + '.' };
    return { ok: true, reason: '' };
  }
  function makeMethod(id, type, isConsumer) {
    const registry = isConsumer ? consumerById : adapterById;
    if (!registry[id]) throw new ModelError('Unknown method: ' + id);
    return { id, params: Object.fromEntries(getParams(id, type || 'i32').map(p => [p.key, p.default])) };
  }
  const makeStage = (id, type = 'i32') => makeMethod(id, type, false);
  const makeConsumer = (id, type = 'i32') => makeMethod(id, type, true);
  function resolveParams(method, type, stageIndex) {
    const params = Object.assign({}, makeMethod(method.id, type, !!consumerById[method.id]).params, method.params || {});
    for (const p of getParams(method.id, type, params)) {
      if (p.key === 'text') params[p.key] = validateString(params[p.key]);
      if (p.type === 'number') params[p.key] = intParam(params[p.key], p.label, p.min, p.max, stageIndex);
      if (p.type === 'select' && !p.options.some(o => o.value === params[p.key])) throw new ModelError('The selected ' + p.label.toLowerCase() + ' is not supported for Item = ' + type + '. Choose a compatible option.', stageIndex, 'type');
    }
    if (method.id === 'chain' || method.id === 'zip') params.extraValues = numericList(params.values, method.id === 'chain' ? type : 'i32', stageIndex);
    return params;
  }
  function rustString(text) {
    let out = '"';
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (ch === '"') out += '\\"';
      else if (ch === '\\') out += '\\\\';
      else if (ch === '\n') out += '\\n';
      else if (ch === '\r') out += '\\r';
      else if (ch === '\t') out += '\\t';
      else if (ch === '\0') out += '\\0';
      else if (cp < 32 || cp === 127) out += '\\u{' + cp.toString(16) + '}';
      else out += ch;
    }
    return out + '"';
  }
  function formatValue(value, type = '') {
    if (type === '()') return '()';
    const result = resultTypes(type);
    if (result) return Object.hasOwn(value, 'Ok') ? 'Ok(' + formatValue(value.Ok, result[0]) + ')' : 'Err(' + formatValue(value.Err, result[1]) + ')';
    const opt = innerType(type, 'Option');
    if (opt) {
      if (value === null || value === undefined) return 'None';
      const actual = typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'Some') ? value.Some : value;
      return 'Some(' + formatValue(actual, opt) + ')';
    }
    const tuple = splitTuple(type);
    if (tuple && Array.isArray(value)) return '(' + value.map((v, i) => formatValue(v, tuple[i])).join(', ') + ')';
    const list = innerType(type, 'Vec') || innerType(type, 'BTreeSet');
    if (Array.isArray(value)) {
      const set = type.startsWith('BTreeSet<');
      return (set ? '{' : '[') + value.map(v => formatValue(v, list || '')).join(', ') + (set ? '}' : ']');
    }
    if (typeof value === 'string') return rustString(value);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (value === null) return 'None';
    if (value && typeof value === 'object' && Object.hasOwn(value, 'Some')) return 'Some(' + formatValue(value.Some, type) + ')';
    return String(value);
  }
  function rustValue(value, type) {
    const result = resultTypes(type);
    if (result) return Object.hasOwn(value, 'Ok') ? 'Ok(' + rustValue(value.Ok, result[0]) + ')' : 'Err(' + rustValue(value.Err, result[1]) + ')';
    const opt = innerType(type, 'Option');
    if (opt) return value === null ? 'None' : 'Some(' + rustValue(value, opt) + ')';
    const vec = innerType(type, 'Vec');
    if (vec) return 'vec![' + value.map(v => rustValue(v, vec)).join(', ') + ']';
    if (typeof value === 'string') return rustString(value);
    return String(value);
  }
  function predicate(value, params) {
    switch (params.predicate) {
      case 'is_ok': return Object.hasOwn(value, 'Ok');
      case 'is_err': return Object.hasOwn(value, 'Err');
      case 'not_empty': return value.length !== 0;
      case 'empty': return value.length === 0;
      case 'contains': return value.includes(params.text);
      case 'starts_with': return value.startsWith(params.text);
      case 'ends_with': return value.endsWith(params.text);
      case 'text_eq': return value === params.text;
      case 'chars_gt': return Array.from(value).length > params.value;
      case 'len_gt': return value.length > params.value;
      case 'is_true': return value === true;
      case 'is_false': return value === false;
      case 'is_some': return value !== null;
      case 'is_none': return value === null;
      case 'even': return value % 2 === 0;
      case 'odd': return value % 2 !== 0;
      case 'positive': return value > 0;
      case 'gt': return value > params.value;
      case 'lt': return value < params.value;
      case 'eq': return value === params.value;
      default: throw new ModelError('Unknown predicate.');
    }
  }
  function predicateRust(params, borrowed) {
    const x = borrowed ? '*x' : 'x';
    switch (params.predicate) {
      case 'is_ok': return 'x.is_ok()';
      case 'is_err': return 'x.is_err()';
      case 'not_empty': return '!x.is_empty()';
      case 'empty': return 'x.is_empty()';
      case 'contains': case 'starts_with': case 'ends_with': return 'x.' + params.predicate + '(' + rustString(params.text) + ')';
      case 'text_eq': return x + ' == ' + rustString(params.text);
      case 'chars_gt': return 'x.chars().count() > ' + params.value;
      case 'len_gt': return 'x.len() > ' + params.value;
      case 'is_true': return x;
      case 'is_false': return '!' + x;
      case 'is_some': return 'x.is_some()';
      case 'is_none': return 'x.is_none()';
      case 'even': return x + ' % 2 == 0';
      case 'odd': return x + ' % 2 != 0';
      case 'positive': return x + ' > 0';
      case 'gt': return x + ' > ' + params.value;
      case 'lt': return x + ' < ' + params.value;
      case 'eq': return x + ' == ' + params.value;
      default: throw new ModelError('Unknown predicate.');
    }
  }
  function stageInfo(method, type, index) {
    const compatible = canAdd(method.id, type);
    if (!compatible.ok) throw new ModelError(compatible.reason, index, 'type');
    const p = resolveParams(method, type, index);
    let outputType = type, rust;
    switch (method.id) {
      case 'map': {
        const codes = { double: '|x| x * 2', add_one: '|x| x + 1', square: '|x| x * x', negate: '|x| -x', abs: '|x| x.abs()', length: '|x| x.chars().count()', uppercase: '|x| x.to_uppercase()', trim: '|x| x.trim().to_owned()', first: '|(first, _)| first', second: '|(_, second)| second', unwrap_or_default: '|x| x.unwrap_or_default()', is_some: '|x| x.is_some()', is_none: '|x| x.is_none()' };
        if (p.op === 'length') outputType = 'usize';
        if (p.op === 'uppercase' || p.op === 'trim') outputType = 'String';
        if (p.op === 'first' || p.op === 'second') outputType = splitTuple(type)[p.op === 'first' ? 0 : 1];
        let closure = codes[p.op];
        if (p.op === 'unwrap_or_default') outputType = innerType(type, 'Option');
        else if (p.op === 'is_some' || p.op === 'is_none') outputType = 'bool';
        else if (innerType(type, 'Option')) closure = '|x| x.map(' + closure + ')';
        rust = '.map(' + closure + ')'; break;
      }
      case 'filter': case 'take_while': case 'skip_while': rust = '.' + method.id + '(|x| ' + predicateRust(p, true) + ')'; break;
      case 'filter_map':
        if (innerType(type, 'Option')) { outputType = innerType(type, 'Option'); rust = '.filter_map(|x| x)'; break; }
        rust = '.filter_map(|x| if x % 2 == 0 { Some(x / 2) } else { None })'; break;
      case 'flat_map':
        if (innerType(type, 'Option')) { outputType = innerType(type, 'Option'); rust = '.flat_map(|x| x.into_iter())'; break; }
        rust = '.flat_map(|x| [x, x * 2])'; break;
      case 'flatten': outputType = innerType(type, 'Vec') || innerType(type, 'Option'); rust = '.flatten()'; break;
      case 'enumerate': outputType = '(usize, ' + type + ')'; rust = '.enumerate()'; break;
      case 'take': case 'skip': rust = '.' + method.id + '(' + p.n + ')'; break;
      case 'step_by': rust = '.step_by(' + p.step + ')'; break;
      case 'chain': rust = '.chain(vec![' + p.extraValues.join(', ') + '])'; break;
      case 'zip': outputType = '(' + type + ', i32)'; rust = p.extraValues.length ? '.zip(vec![' + p.extraValues.map(n => n + '_i32').join(', ') + '])' : '.zip(Vec::<i32>::new())'; break;
      case 'scan': rust = '.scan(' + p.seed + '_' + type + ', |acc, x| { *acc += x; Some(*acc) })'; break;
      case 'inspect': rust = '.inspect(|x| println!("inspect: {x:?}"))'; break;
      default: throw new ModelError('Unsupported adapter.', index);
    }
    return { id: method.id, index, params: p, label: rust, rust, typeIn: type, typeOut: outputType, type: outputType, tokens: [], removed: [], detail: adapterById[method.id].detail, previewError: null, previewTruncated: false };
  }
  function mapped(value, stage) {
    const optionType = innerType(stage.typeIn, 'Option');
    if (optionType && ['double', 'add_one', 'square', 'negate', 'abs'].includes(stage.params.op) && value === null) return null;
    const type = optionType || stage.typeOut, index = stage.index;
    switch (stage.params.op) {
      case 'unwrap_or_default': return value ?? 0;
      case 'is_some': return value !== null;
      case 'is_none': return value === null;
      case 'double': return checked(value * 2, type, index);
      case 'add_one': return checked(value + 1, type, index);
      case 'square': return checked(value * value, type, index);
      case 'negate': return checked(-value, type, index);
      case 'abs': return checked(Math.abs(value), type, index);
      case 'length': return Array.from(value).length;
      case 'uppercase': return value.toUpperCase();
      // Rust char::is_whitespace uses Unicode White_Space. JavaScript trim()
      // differs for U+0085 and U+FEFF, so mirror the Rust set explicitly.
      case 'trim': return value.replace(/^[\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+|[\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+$/gu, '');
      case 'first': return value[0];
      case 'second': return value[1];
      default: throw new ModelError('Unsupported map operation.', index);
    }
  }
  function makeToken(value, origins, id, type) { return { value, origins: origins.slice(), id, type }; }
  function sourceIterator(tokens, emit) {
    return (function* () {
      for (const token of tokens) {
        emit({ stageIndex: -1, kind: 'yield', value: token.value, origins: token.origins, tokenId: token.id, type: token.type, message: 'Source yields ' + formatValue(token.value, token.type) + '.' });
        yield token;
      }
    })();
  }
  function adapt(upstream, stage, emit) {
    const { id, params: p, index, typeIn, typeOut } = stage;
    let serial = 0;
    const yieldToken = (token, value = token.value, message = '') => {
      const result = makeToken(value, token.origins, token.id + ':' + index + ':' + serial++, typeOut);
      emit({ stageIndex: index, kind: 'yield', value, inputValue: token.value, origins: result.origins, tokenId: result.id, type: typeOut, message: message || id + ' yields ' + formatValue(value, typeOut) + '.' });
      return result;
    };
    const drop = (token, message) => emit({ stageIndex: index, kind: 'drop', value: token.value, origins: token.origins, tokenId: token.id, type: typeIn, message });
    return (function* () {
      if (innerType(typeIn, 'Option') && (id === 'filter_map' || id === 'flat_map')) {
        for (const token of upstream) {
          if (token.value === null) drop(token, id + ' skips None.');
          else yield yieldToken(token, token.value, id + ' yields ' + formatValue(token.value, typeOut) + ' from Some.');
        }
        return;
      }
      switch (id) {
        case 'map':
          for (const token of upstream) { const result = mapped(token.value, stage); yield yieldToken(token, result, 'map: ' + formatValue(token.value, typeIn) + ' becomes ' + formatValue(result, typeOut) + '.'); }
          return;
        case 'filter':
          for (const token of upstream) {
            if (predicate(token.value, p)) yield yieldToken(token, token.value, 'filter keeps ' + formatValue(token.value, typeIn) + '.');
            else drop(token, 'filter rejects ' + formatValue(token.value, typeIn) + '.');
          } return;
        case 'filter_map':
          for (const token of upstream) {
            if (token.value % 2 === 0) yield yieldToken(token, Math.trunc(token.value / 2), 'filter_map returns Some(' + Math.trunc(token.value / 2) + ').');
            else drop(token, 'filter_map returns None for ' + token.value + '.');
          } return;
        case 'flat_map':
          for (const token of upstream) {
            const doubled = checked(token.value * 2, typeOut, index);
            yield yieldToken(token, token.value, 'flat_map yields the first item from [' + token.value + ', ' + doubled + '].');
            yield yieldToken(token, doubled, 'flat_map yields the second item from [' + token.value + ', ' + doubled + '].');
          } return;
        case 'flatten':
          for (const token of upstream) {
            const inner = typeIn.startsWith('Vec<') ? token.value : token.value === null ? [] : [token.value];
            if (!inner.length) drop(token, 'flatten finds no inner items in ' + formatValue(token.value, typeIn) + '.');
            for (const value of inner) yield yieldToken(token, value, 'flatten yields ' + formatValue(value, typeOut) + ' from ' + formatValue(token.value, typeIn) + '.');
          } return;
        case 'enumerate': {
          let i = 0;
          for (const token of upstream) yield yieldToken(token, [i++, token.value]);
          return;
        }
        case 'take': {
          let count = 0;
          while (count < p.n) {
            const next = upstream.next(); if (next.done) return;
            count++; yield yieldToken(next.value);
          }
          emit({ stageIndex: index, kind: 'stop', origins: [], message: 'take(' + p.n + ') reached its limit; no further upstream request.' });
          return;
        }
        case 'skip': {
          let count = 0;
          while (count < p.n) {
            const next = upstream.next(); if (next.done) return;
            count++; drop(next.value, 'skip discards prefix item ' + count + ' of ' + p.n + '.');
          }
          for (const token of upstream) yield yieldToken(token);
          return;
        }
        case 'take_while':
          for (const token of upstream) {
            if (!predicate(token.value, p)) { drop(token, 'take_while consumes the first failing item and stops.'); return; }
            yield yieldToken(token);
          } return;
        case 'skip_while': {
          let skipping = true;
          for (const token of upstream) {
            if (skipping && predicate(token.value, p)) { drop(token, 'skip_while discards this item in the passing prefix.'); continue; }
            skipping = false; yield yieldToken(token);
          } return;
        }
        case 'step_by': {
          while (true) {
            const next = upstream.next(); if (next.done) return;
            yield yieldToken(next.value);
            for (let i = 1; i < p.step; i++) {
              const skipped = upstream.next(); if (skipped.done) return;
              drop(skipped.value, 'step_by(' + p.step + ') skips this item in this next()-driven schedule.');
            }
          }
        }
        case 'chain':
          for (const token of upstream) yield yieldToken(token);
          for (let i = 0; i < p.extraValues.length; i++) {
            const token = makeToken(p.extraValues[i], ['chain:' + index + ':' + i], 'extra:' + index + ':' + i, typeOut);
            yield yieldToken(token, token.value, 'chain yields ' + token.value + ' from the appended iterator.');
          } return;
        case 'zip': {
          let i = 0;
          while (true) {
            const left = upstream.next(); if (left.done) return;
            if (i >= p.extraValues.length) { drop(left.value, 'zip pulled the left item, then found the right iterator exhausted.'); return; }
            yield yieldToken(left.value, [left.value.value, p.extraValues[i++]]);
          }
        }
        case 'scan': {
          let sum = p.seed;
          const origins = new Set();
          for (const token of upstream) {
            sum = checked(sum + token.value, typeOut, index);
            for (const origin of token.origins) origins.add(origin);
            yield yieldToken(Object.assign({}, token, { origins: Array.from(origins) }), sum, 'scan updates its running sum to ' + sum + '.');
          }
          return;
        }
        case 'inspect':
          for (const token of upstream) {
            emit({ stageIndex: index, kind: 'inspect', value: token.value, origins: token.origins, tokenId: token.id, type: typeIn, message: 'inspect observes ' + formatValue(token.value, typeIn) + ' by reference.' });
            yield yieldToken(token);
          } return;
      }
    })();
  }
  function buildIterator(sourceTokens, stages, emit) {
    let iter = sourceIterator(sourceTokens, emit);
    for (const stage of stages) iter = adapt(iter, stage, emit);
    return iter;
  }
  function compare(a, b, type) {
    const result = resultTypes(type);
    if (result) {
      const aOk = Object.hasOwn(a, 'Ok'), bOk = Object.hasOwn(b, 'Ok');
      return aOk !== bOk ? (aOk ? -1 : 1) : aOk ? compare(a.Ok, b.Ok, result[0]) : compare(a.Err, b.Err, result[1]);
    }
    if (isNumeric(type) || type === 'bool') return a === b ? 0 : a < b ? -1 : 1;
    const opt = innerType(type, 'Option');
    if (opt) return a === null ? (b === null ? 0 : -1) : b === null ? 1 : compare(a, b, opt);
    if (isWord(type)) {
      const ac = Array.from(a, c => c.codePointAt(0)), bc = Array.from(b, c => c.codePointAt(0));
      for (let i = 0; i < Math.min(ac.length, bc.length); i++) if (ac[i] !== bc[i]) return ac[i] < bc[i] ? -1 : 1;
      return ac.length === bc.length ? 0 : ac.length < bc.length ? -1 : 1;
    }
    const vec = innerType(type, 'Vec'), tuple = splitTuple(type);
    if (vec || tuple) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = compare(a[i], b[i], vec || tuple[i]); if (c) return c; }
      return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
    }
    throw new ModelError('No comparison example for ' + type + '.', -1, 'type');
  }
  function consumerInfo(method, type, index) {
    const availability = canConsume(method.id, type);
    if (!availability.ok) throw new ModelError(availability.reason, index, 'type');
    const p = resolveParams(method, type, index), id = method.id;
    let rust, resultType = type;
    switch (id) {
      case 'collect':
        if (p.target === 'result') {
          const [ok, error] = resultTypes(type);
          resultType = 'Result<Vec<' + ok + '>, ' + error + '>';
          rust = '.collect::<Result<Vec<_>, _>>()'; break;
        }
        if (p.target === 'vec' && resultTypes(type)) {
          resultType = 'Vec<' + type + '>';
          rust = '.collect::<Vec<Result<_, _>>>()'; break;
        }
        resultType = p.target === 'vec' ? 'Vec<' + type + '>' : p.target === 'btreeset' ? 'BTreeSet<' + type + '>' : 'String';
        rust = p.target === 'vec' ? '.collect::<Vec<_>>()' : p.target === 'btreeset' ? '.collect::<std::collections::BTreeSet<_>>()' : '.collect::<String>()'; break;
      case 'sum': case 'product': rust = '.' + id + '::<' + type + '>()'; break;
      case 'fold': rust = '.fold(' + p.seed + '_' + type + ', |acc, x| acc + x)'; break;
      case 'reduce': rust = '.reduce(|acc, x| acc + x)'; resultType = 'Option<' + type + '>'; break;
      case 'count': rust = '.count()'; resultType = 'usize'; break;
      case 'any': case 'all': rust = '.' + id + '(|x| ' + predicateRust(p, false) + ')'; resultType = 'bool'; break;
      case 'find': rust = '.find(|x| ' + predicateRust(p, true) + ')'; resultType = 'Option<' + type + '>'; break;
      case 'position': rust = '.position(|x| ' + predicateRust(p, false) + ')'; resultType = 'Option<usize>'; break;
      case 'next': case 'last': case 'min': case 'max': rust = '.' + id + '()'; resultType = 'Option<' + type + '>'; break;
      case 'partition': rust = '.partition::<Vec<_>, _>(|x| ' + predicateRust(p, true) + ')'; resultType = '(Vec<' + type + '>, Vec<' + type + '>)'; break;
      case 'for_each': rust = '.for_each(|x| println!("{x:?}"))'; resultType = '()'; break;
      default: throw new ModelError('Unsupported terminal method.', index);
    }
    return { id, params: p, rust, label: rust, type: resultType, itemType: type, index, receiver: consumerById[id].receiver };
  }
  function consume(iter, config, emit) {
    const { id, params: p, itemType, type, index } = config;
    let count = 0, shortCircuit = false, values = [], chosen = null, acc;
    let collectedTokens = [], chosenToken = null;
    const receivedOrigins = new Set(), groups = [[], []];
    if (id === 'sum') acc = 0;
    if (id === 'product') acc = 1;
    if (id === 'fold') acc = p.seed;
    if (id === 'any') acc = false;
    if (id === 'all') acc = true;
    if (id === 'partition') acc = [[], []];
    const receive = token => {
      count++;
      for (const origin of token.origins) receivedOrigins.add(origin);
      if (count > LIMITS.outputs) throw new ModelError('This visual model stops after ' + LIMITS.outputs + ' terminal items. Add take() or reduce the input. Rust does not have this limit.', index, 'limit');
      emit({ stageIndex: index, kind: 'consume', value: token.value, origins: token.origins, tokenId: token.id, type: itemType, message: id + ' receives ' + formatValue(token.value, itemType) + '.', consumedCount: count });
    };
    for (const token of iter) {
      receive(token);
      const v = token.value, previousChosen = chosen;
      switch (id) {
        case 'collect':
          if (p.target === 'result') {
            if (Object.hasOwn(v, 'Err')) {
              chosen = v; shortCircuit = true;
            } else {
              values.push(v.Ok);
              collectedTokens.push(makeToken(v.Ok, token.origins, token.id, resultTypes(itemType)[0]));
            }
          } else { values.push(v); collectedTokens.push(token); }
          break;
        case 'sum': case 'fold': acc = checked(acc + v, itemType, index); break;
        case 'product': acc = checked(acc * v, itemType, index); break;
        case 'reduce': acc = count === 1 ? v : checked(acc + v, itemType, index); break;
        case 'count': break;
        case 'any': if (predicate(v, p)) { acc = true; shortCircuit = true; } break;
        case 'all': if (!predicate(v, p)) { acc = false; shortCircuit = true; } break;
        case 'find': if (predicate(v, p)) { chosen = { Some: v }; shortCircuit = true; } break;
        case 'position': if (predicate(v, p)) { chosen = { Some: count - 1 }; shortCircuit = true; } break;
        case 'next': chosen = { Some: v }; shortCircuit = true; break;
        case 'last': chosen = { Some: v }; break;
        case 'min': if (chosen === null || compare(v, chosen.Some, itemType) < 0) chosen = { Some: v }; break;
        case 'max': if (chosen === null || compare(v, chosen.Some, itemType) >= 0) chosen = { Some: v }; break;
        case 'partition': {
          const group = predicate(v, p) ? 0 : 1;
          acc[group].push(v); groups[group].push(token); break;
        }
        case 'for_each': break;
      }
      if (chosen !== previousChosen) chosenToken = token;
      if (shortCircuit) break;
    }
    let value;
    if (id === 'collect') {
      if (p.target === 'btreeset') {
        const unique = [];
        for (const token of collectedTokens.slice().sort((a, b) => compare(a.value, b.value, itemType))) {
          const previous = unique[unique.length - 1];
          // Equal set entries represent all contributing inputs, not just the first.
          if (previous && compare(previous.value, token.value, itemType) === 0) {
            previous.origins = [...new Set([...previous.origins, ...token.origins])];
          } else unique.push({ ...token, origins: token.origins.slice() });
        }
        collectedTokens = unique;
        value = unique.map(token => token.value);
      }
      else if (p.target === 'result') {
        value = chosen || { Ok: values };
        if (chosen) collectedTokens = [];
      }
      else if (p.target === 'string') value = values.join('');
      else value = values;
    } else if (id === 'count') value = count;
    else if (id === 'reduce') value = count ? { Some: acc } : null;
    else if (['find', 'position', 'next', 'last', 'min', 'max'].includes(id)) value = chosen;
    else if (id === 'for_each') value = null;
    else value = acc;
    const display = formatValue(value, type);
    emit({ stageIndex: index, kind: 'stop', origins: [], value, type, message: id + ' returns ' + display + (shortCircuit ? '; this method stops requesting items.' : '.'), consumedCount: count });
    // Selected values retain their own lineage; aggregates depend on all received items.
    const resultOrigins = chosenToken ? chosenToken.origins : [...receivedOrigins];
    const resultToken = id !== 'for_each' && value !== null && resultOrigins.length
      ? makeToken(value, resultOrigins, 'result', type) : null;
    return { value, display, type, tokens: collectedTokens, groups, resultToken, description: consumerById[id].detail, consumedCount: count, sourceReadCount: 0, shortCircuit, receiver: config.receiver, rust: config.rust };
  }
  function rustProgram(source, stages, terminal) {
    const mutable = terminal.receiver === '&mut self' ? 'mut ' : '';
    const data = source.values.map(v => rustValue(v, source.type)).join(', ');
    return 'fn main() {\n' +
      '    let input: Vec<' + source.type + '> = vec![' + data + '];\n\n' +

      '    let ' + mutable + 'iter = input\n' +
      '        .into_iter()' + stages.map(s => '\n        ' + s.rust).join('') + ';\n\n' +
      '    let result = iter' + terminal.rust + ';\n' +
      '    println!("{result:?}");\n' +
      '}';
  }
  function evaluate(state) {
    const output = { source: { tokens: [], values: [], type: 'i32', rust: '.into_iter()' }, stages: [], trace: [], result: null, code: '', lastType: 'i32', terminal: null, error: null, traceNote: 'One next()-driven teaching trace. The preview rows are conceptual sequences, not intermediate allocations. Rust can use specialized traversal, and step_by may pull skipped inputs at a different time.' };
    try {
      state = state || {};
      const sourceState = state.source || {}, sourceKind = sourceState.kind || 'numbers';
      const sourceDef = sources.find(s => s.id === sourceKind);
      if (!sourceDef) throw new ModelError('Choose a supported source type.', -1, 'input');
      const values = parseInput(sourceState.input ?? sourceDef.defaultInput, sourceKind);
      output.source = { kind: sourceKind, values, type: sourceDef.itemType, itemType: sourceDef.itemType, rust: '.into_iter()', tokens: values.map((v, i) => makeToken(v, [i], 'source:' + i, sourceDef.itemType)) };
      let type = sourceDef.itemType;
      output.lastType = type;
      const rawStages = state.stages || [];
      if (rawStages.length > LIMITS.stages) throw new ModelError('This visual model supports at most ' + LIMITS.stages + ' adapters.', LIMITS.stages, 'limit');
      for (let i = 0; i < rawStages.length; i++) {
        const info = stageInfo(rawStages[i], type, i); output.stages.push(info); type = info.typeOut; output.lastType = type;
      }
      const terminal = consumerInfo(state.consumer || makeConsumer('collect', type), type, rawStages.length);
      output.terminal = terminal;
      output.code = rustProgram(output.source, output.stages, terminal);
      // Each row is a separately evaluated prefix, intentionally distinct from the demand trace.
      for (let i = 0; i < output.stages.length; i++) {
        const row = output.stages[i];
        const previewEmit = event => {
          if (event.stageIndex === i && event.kind === 'drop') row.removed.push(makeToken(event.value, event.origins || [], event.tokenId || 'removed', event.type));
        };
        try {
          const iterator = buildIterator(output.source.tokens, output.stages.slice(0, i + 1), previewEmit);
          for (const token of iterator) {
            if (row.tokens.length >= LIMITS.preview) { row.previewTruncated = true; break; }
            row.tokens.push(token);
          }
        } catch (error) {
          row.previewError = error.message;
        }
        row.stats = { in: i === 0 ? output.source.tokens.length : output.stages[i - 1].tokens.length, out: row.tokens.length };
      }
      let sourceReads = 0;
      const emit = event => {
        if (event.stageIndex === -1 && event.kind === 'yield') sourceReads++;
        if (output.trace.length >= LIMITS.events) throw new ModelError('The event trace reached the visual model’s safety limit. Try fewer adapters or add take().', event.stageIndex, 'limit');
        output.trace.push(Object.assign({ sequence: output.trace.length, origins: [] }, event));
      };
      const iter = buildIterator(output.source.tokens, output.stages, emit);
      output.result = consume(iter, terminal, emit);
      output.result.sourceReadCount = sourceReads;
      output.result.sourceTotal = output.source.tokens.length;
      return output;
    } catch (error) {
      output.error = { stageIndex: Number.isInteger(error.stageIndex) ? error.stageIndex : -1, message: error.message || 'The model could not evaluate this pipeline.', kind: error.kind || 'model' };
      return output;
    }
  }
  const API = { sources, adapters, consumers, limits: LIMITS, parseInput, makeStage, makeConsumer, canAdd, canConsume, getParams, evaluate, formatValue, splitTuple, docs: DOCS };
  global.RustLab = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* Original explanatory copy and examples; official Rust references are linked by the method registry. */
// Method documentation for the focused pipeline editor.
// Signatures use the standard-library names and omit only redundant formatting.
globalThis.RustMethodDocs = {
  source: {
    signature: "fn into_iter(self) -> Self::IntoIter\nwhere Self: IntoIterator",
    behavior: "The source here is an owned Vec<T>. Calling into_iter moves that vector and creates an iterator whose Item is T. It does not collect, transform, or visit the items yet.",
    caution: "iter() on a Vec yields &T; iter_mut() yields &mut T. IntoIterator is implemented for references too, so into_iter does not universally mean owned elements. For Vec<&str>, Item remains &str.",
    example: `let values = vec![2, 4, 6];
let mut iter = values.into_iter();
assert_eq!(iter.next(), Some(2));
// values has been moved; iter owns its remaining elements.`,
    related: ["map", "filter", "next", "collect"]
  },
  map: {
    signature: "fn map<B, F>(self, f: F) -> Map<Self, F>\nwhere Self: Sized, F: FnMut(Self::Item) -> B",
    behavior: "Produces one output for each input that is requested. The output Item is B, so a map can turn strings into lengths, extract a tuple field, or construct an entirely different type.",
    closure: "Receives Item by value. If Item is a reference, the closure receives that reference. Returning a reference must obey Rust's normal lifetime rules.",
    caution: "This editor supplies a small set of closures; Rust's map is not restricted to these transformations.",
    example: `let lengths = vec!["rust", "iterator"].into_iter()
    .map(|word| word.chars().count())
    .collect::<Vec<_>>();
assert_eq!(lengths, vec![4, 8]);`,
    related: ["filter_map", "flat_map", "inspect"]
  },
  filter: {
    signature: "fn filter<P>(self, predicate: P) -> Filter<Self, P>\nwhere Self: Sized, P: FnMut(&Self::Item) -> bool",
    behavior: "Yields each item whose predicate returns true, preserving its value, type, and relative order. One downstream request may inspect several upstream items before a match is found.",
    closure: "Borrows the item as &Item. With into_iter on Vec<i32>, the predicate sees &i32. With iter(), Item is &i32 and the predicate sees &&i32.",
    caution: "The editor offers type-specific predicate presets for numbers, strings, lists, options, results, and booleans. Rust can filter any item type using a suitable predicate.",
    example: `let kept = vec![1, 2, 3, 4].into_iter()
    .filter(|x| *x % 2 == 0)
    .collect::<Vec<_>>();
assert_eq!(kept, vec![2, 4]);`,
    related: ["filter_map", "take_while", "find"]
  },
  filter_map: {
    signature: "fn filter_map<B, F>(self, f: F) -> FilterMap<Self, F>\nwhere Self: Sized, F: FnMut(Self::Item) -> Option<B>",
    behavior: "Combines selection and transformation. Some(value) yields value; None discards that input and continues searching. The resulting Item is B, without the Option wrapper.",
    closure: "Receives Item by value and returns Option<B>.",
    caution: "None skips one input; it does not stop the iterator. For numeric input, this editor keeps even numbers and halves them; for Option input, it returns each option unchanged so Some values are unwrapped and None is skipped.",
    example: `let parsed = vec!["12", "bad", "-3"].into_iter()
    .filter_map(|s| s.parse::<i32>().ok())
    .collect::<Vec<_>>();
assert_eq!(parsed, vec![12, -3]);`,
    related: ["filter", "map", "flatten", "scan"]
  },
  flat_map: {
    signature: "fn flat_map<U, F>(self, f: F) -> FlatMap<Self, U, F>\nwhere Self: Sized, U: IntoIterator,\n      F: FnMut(Self::Item) -> U",
    behavior: "Maps each requested input to an iterable, then yields that iterable's items before advancing to the next input. Each input can produce zero, one, or many outputs. The output Item is U::Item.",
    closure: "Receives Item by value and returns a value implementing IntoIterator. An array, Vec, range, or Option can serve as the inner iterable.",
    caution: "The returned iterable must not borrow a local value that the closure drops before iteration can use it.",
    example: `let expanded = vec![2, 5].into_iter()
    .flat_map(|x| [x, x * 2])
    .collect::<Vec<_>>();
assert_eq!(expanded, vec![2, 4, 5, 10]);`,
    related: ["map", "flatten", "chain"]
  },
  flatten: {
    signature: "fn flatten(self) -> Flatten<Self>\nwhere Self: Sized, Self::Item: IntoIterator",
    behavior: "Yields the items inside each upstream iterable in order. It removes one level of iteration. Nested Vec values yield their elements; Option yields one item for Some and none for None.",
    caution: "Strings do not implement IntoIterator; choose chars() or bytes() explicitly. Flattening Result items discards Err values, unlike collecting into Result, which returns an error.",
    example: `let values = vec![Some(2), None, Some(5)].into_iter()
    .flatten()
    .collect::<Vec<_>>();
assert_eq!(values, vec![2, 5]);`,
    related: ["flat_map", "filter_map", "collect"]
  },
  enumerate: {
    signature: "fn enumerate(self) -> Enumerate<Self>\nwhere Self: Sized",
    behavior: "Pairs every yielded item with a zero-based usize counter. Item becomes (usize, Item). The counter describes the iterator at this point in the chain, rather than a permanent source position.",
    caution: "Filtering before enumerate produces consecutive indices. Filtering after it can leave gaps. Project the tuple's value field with map before applying a numeric-only editor preset.",
    example: `let indexed = vec![4, 7, 9].into_iter()
    .skip(1).enumerate()
    .collect::<Vec<_>>();
assert_eq!(indexed, vec![(0, 7), (1, 9)]);`,
    related: ["map", "zip", "position"]
  },
  take: {
    signature: "fn take(self, n: usize) -> Take<Self>\nwhere Self: Sized",
    behavior: "Yields at most n items from its upstream iterator. If upstream ends sooner, the output is shorter. The limit counts items at this stage, after earlier transformations and filters.",
    empty: "take(0) yields no items and does not request any upstream items.",
    caution: "Position matters: taking three source items before filtering can produce fewer matches than filtering first and taking three matches. Earlier adapters remain lazy.",
    example: `let values = vec![1, 2, 3, 4, 5, 6].into_iter()
    .filter(|x| *x % 2 == 0).take(2)
    .collect::<Vec<_>>();
assert_eq!(values, vec![2, 4]);`,
    related: ["skip", "take_while", "next"]
  },
  skip: {
    signature: "fn skip(self, n: usize) -> Skip<Self>\nwhere Self: Sized",
    behavior: "Discards up to n items, then yields the remaining sequence. Skipping occurs when the iterator is driven, not when the adapter is constructed. Item stays unchanged.",
    empty: "If n is at least the available item count, the iterator yields no items.",
    caution: "The skipped count applies after all earlier adapters. Side effects in earlier adapters can still run for skipped items; exact traversal may be specialized.",
    example: `let tail = vec![2, 4, 6, 8].into_iter()
    .skip(2).collect::<Vec<_>>();
assert_eq!(tail, vec![6, 8]);`,
    related: ["take", "skip_while", "step_by"]
  },
  take_while: {
    signature: "fn take_while<P>(self, predicate: P) -> TakeWhile<Self, P>\nwhere Self: Sized, P: FnMut(&Self::Item) -> bool",
    behavior: "Yields an initial sequence of passing items. At the first false predicate, the adapter stops yielding permanently, even if later source items would pass.",
    closure: "The predicate borrows each tested item as &Item.",
    caution: "The first failing item was already requested upstream. It is consumed but not yielded. This is a prefix operation, not a filter over the whole sequence.",
    example: `let prefix = vec![2, 4, 1, 6].into_iter()
    .take_while(|x| *x % 2 == 0)
    .collect::<Vec<_>>();
assert_eq!(prefix, vec![2, 4]);`,
    related: ["filter", "take", "skip_while"]
  },
  skip_while: {
    signature: "fn skip_while<P>(self, predicate: P) -> SkipWhile<Self, P>\nwhere Self: Sized, P: FnMut(&Self::Item) -> bool",
    behavior: "Discards the initial passing prefix. The first failing item is yielded, and every later item is yielded without calling the predicate again.",
    closure: "The predicate receives &Item while the adapter is still skipping.",
    caution: "A later item that satisfies the predicate is kept. Use filter when every item should be tested independently.",
    example: `let tail = vec![2, 4, 1, 6].into_iter()
    .skip_while(|x| *x % 2 == 0)
    .collect::<Vec<_>>();
assert_eq!(tail, vec![1, 6]);`,
    related: ["filter", "skip", "take_while"]
  },
  step_by: {
    signature: "fn step_by(self, step: usize) -> StepBy<Self>\nwhere Self: Sized",
    behavior: "Yields the first available item, then every step-th item after it. Item is unchanged. For example, step 3 selects positions 0, 3, 6, and so on.",
    caution: "step must be greater than zero; zero panics in Rust. The yielded sequence is defined, but the timing of skipped upstream pulls is not fixed. The animation shows one legal next-driven schedule.",
    example: `let sampled = vec![10, 20, 30, 40, 50].into_iter()
    .step_by(2).collect::<Vec<_>>();
assert_eq!(sampled, vec![10, 30, 50]);`,
    related: ["skip", "take", "enumerate"]
  },
  chain: {
    signature: "fn chain<U>(self, other: U) -> Chain<Self, U::IntoIter>\nwhere Self: Sized, U: IntoIterator<Item = Self::Item>",
    behavior: "Yields the first iterator until it ends, then yields the second. Both sides must produce the same Item type. Their iterator types themselves may differ.",
    caution: "Once chain switches to the second iterator, it does not resume the first. The editor's appended-values field supplies a numeric Vec; Rust accepts any compatible IntoIterator.",
    example: `let joined = vec![2, 4].into_iter()
    .chain(vec![6, 8])
    .collect::<Vec<_>>();
assert_eq!(joined, vec![2, 4, 6, 8]);`,
    related: ["zip", "flat_map", "collect"]
  },
  zip: {
    signature: "fn zip<U>(self, other: U) -> Zip<Self, U::IntoIter>\nwhere Self: Sized, U: IntoIterator",
    behavior: "Pairs corresponding items into (left, right). The output ends when either iterator ends, so its length cannot exceed the shorter input. The two Item types may differ.",
    caution: "When advancing with next(), zip can request a left item and then discover that the right iterator is exhausted. An unmatched left item can therefore be consumed. The trace exposes this permitted pull order.",
    example: `let pairs = vec![2, 4, 6].into_iter()
    .zip(vec![10, 20]).collect::<Vec<_>>();
assert_eq!(pairs, vec![(2, 10), (4, 20)]);`,
    related: ["enumerate", "chain", "map"]
  },
  scan: {
    signature: "fn scan<St, B, F>(self, initial: St, f: F) -> Scan<Self, St, F>\nwhere Self: Sized, F: FnMut(&mut St, Self::Item) -> Option<B>",
    behavior: "Carries mutable state between calls and can yield a derived value at each step. The state type St and output Item B may both differ from the input Item.",
    closure: "Receives &mut St and Item, and returns Option<B>. This editor's running-sum closure always returns Some.",
    caution: "None ends a normal collection pass. Scan itself is not necessarily fused: another manual next() can invoke the closure again. None is not a request to skip one item as it is in filter_map.",
    example: `let totals = vec![2, 5, 3].into_iter()
    .scan(0, |sum, x| { *sum += x; Some(*sum) })
    .collect::<Vec<_>>();
assert_eq!(totals, vec![2, 7, 10]);`,
    related: ["fold", "reduce", "filter_map"]
  },
  inspect: {
    signature: "fn inspect<F>(self, f: F) -> Inspect<Self, F>\nwhere Self: Sized, F: FnMut(&Self::Item)",
    behavior: "Calls a closure for items passing this point, then yields each item unchanged. Useful for observing values between adapters without adding a separate collection step.",
    closure: "Receives &Item and returns (). It observes the item rather than replacing it.",
    caution: "Inspect is lazy. No observation happens until the pipeline is driven, and early stopping can leave source items unobserved. Moving inspect before or after filter changes what it sees.",
    example: `let first = vec![2, 4, 6].into_iter()
    .inspect(|x| println!("seen: {x}"))
    .take(1).collect::<Vec<_>>();
// Prints seen: 2; first is [2].`,
    related: ["map", "for_each", "take"]
  },
  collect: {
    signature: "fn collect<B>(self) -> B\nwhere Self: Sized, B: FromIterator<Self::Item>",
    behavior: "Builds the chosen destination through FromIterator. Vec preserves order and duplicates; BTreeSet sorts and deduplicates; String concatenates compatible string-like items without a separator. Type annotations or turbofish syntax choose the destination.",
    empty: "Empty input produces an empty collection or String. Collecting into Result<Vec<_>, _> produces Ok([]).",
    caution: "Vec<Result<_, _>> keeps every Ok and Err. Result<Vec<_>, _> returns the first Err without requesting later items, discarding earlier successes; with no errors it returns Ok containing all values. Collecting into Option is not simulated here.",
    example: `let unique = vec![3, 1, 3].into_iter()
    .collect::<std::collections::BTreeSet<_>>();
assert_eq!(unique.into_iter().collect::<Vec<_>>(), vec![1, 3]);`,
    related: ["partition", "fold", "sum"]
  },
  sum: {
    signature: "fn sum<S>(self) -> S\nwhere Self: Sized, S: Sum<Self::Item>",
    behavior: "Combines iterator items using the chosen result type's Sum implementation. For the numeric examples this is addition. The result type is not universally required to equal Item.",
    empty: "For i32 and usize, an empty iterator sums to 0.",
    caution: "Numeric overflow is possible. The editor reports overflow rather than assuming debug panics or release wrapping. The generic Sum trait can also support types beyond numbers.",
    example: `let total = vec![2, 5, 3].into_iter().sum::<i32>();
assert_eq!(total, 10);`,
    related: ["fold", "reduce", "product", "scan"]
  },
  product: {
    signature: "fn product<P>(self) -> P\nwhere Self: Sized, P: Product<Self::Item>",
    behavior: "Combines iterator items using Product. For this editor's numeric examples, each item multiplies the accumulator. A result type annotation may be needed when Rust cannot infer the Product implementation.",
    empty: "For i32 and usize, the product of an empty iterator is 1.",
    caution: "Products grow quickly. This editor reports integer overflow rather than silently wrapping. A zero result does not generally mean remaining items can be ignored; numeric product continues consuming them.",
    example: `let total = vec![2, 3, 4].into_iter().product::<i32>();
assert_eq!(total, 24);`,
    related: ["sum", "fold", "reduce"]
  },
  fold: {
    signature: "fn fold<B, F>(self, initial: B, f: F) -> B\nwhere Self: Sized, F: FnMut(B, Self::Item) -> B",
    behavior: "Starts with an explicit accumulator and folds items into it in iterator order. B may differ from Item, but the closure must return B on every call. Takes the iterator by value.",
    closure: "Receives the current accumulator and Item by value, then returns the next accumulator.",
    empty: "Returns the initial accumulator without calling the closure.",
    example: `let text = vec![2, 5, 3].into_iter()
    .fold(String::new(), |s, x| s + &x.to_string());
assert_eq!(text, "253");`,
    related: ["reduce", "scan", "sum", "for_each"]
  },
  reduce: {
    signature: "fn reduce<F>(self, f: F) -> Option<Self::Item>\nwhere Self: Sized,\n      F: FnMut(Self::Item, Self::Item) -> Self::Item",
    behavior: "Uses the first item as the accumulator, then combines later items in order. Unlike fold, there is no explicit initial value and the accumulator has the same type as Item.",
    closure: "Receives two Item values and returns one Item.",
    empty: "Returns None. A one-item iterator returns Some(item) without calling the closure.",
    example: `let total = vec![2, 5, 3].into_iter()
    .reduce(|a, b| a + b);
assert_eq!(total, Some(10));`,
    related: ["fold", "sum", "min", "max"]
  },
  count: {
    signature: "fn count(self) -> usize\nwhere Self: Sized",
    behavior: "Returns the number of items yielded by this iterator. It counts items reaching the consuming operation, after all preceding adapters, rather than the number of elements in the original source.",
    empty: "Returns 0.",
    caution: "Count is a consuming operation. Use a collection's len() when you only need its existing length. An infinite iterator cannot be fully counted; upstream take can bound the work.",
    example: `let count = vec![1, 2, 3, 4].into_iter()
    .filter(|x| *x % 2 == 0).count();
assert_eq!(count, 2);`,
    related: ["enumerate", "take", "collect"]
  },
  any: {
    signature: "fn any<F>(&mut self, f: F) -> bool\nwhere Self: Sized, F: FnMut(Self::Item) -> bool",
    behavior: "Returns true at the first passing item and stops requesting more items. If no item passes, it returns false. The iterator is borrowed mutably, so subsequent items may remain available afterward.",
    closure: "Receives Item by value; Item may itself be a reference. The matching item is consumed too.",
    empty: "Returns false without calling the predicate.",
    example: `let mut iter = vec![2, 5, 8].into_iter();
assert!(iter.any(|x| x > 4));
assert_eq!(iter.next(), Some(8));`,
    related: ["all", "find", "position"]
  },
  all: {
    signature: "fn all<F>(&mut self, f: F) -> bool\nwhere Self: Sized, F: FnMut(Self::Item) -> bool",
    behavior: "Returns false at the first failing item and stops requesting more. If every requested item passes and the iterator ends, it returns true. The iterator is mutably borrowed rather than moved.",
    closure: "Receives Item by value. The first failing item is consumed; later items may remain.",
    empty: "Returns true without calling the predicate: there is no counterexample.",
    example: `let mut iter = vec![2, -1, 8].into_iter();
assert!(!iter.all(|x| x > 0));
assert_eq!(iter.next(), Some(8));`,
    related: ["any", "find", "take_while"]
  },
  find: {
    signature: "fn find<P>(&mut self, predicate: P) -> Option<Self::Item>\nwhere Self: Sized, P: FnMut(&Self::Item) -> bool",
    behavior: "Returns the first passing item inside Some and stops. All earlier tested items and the matching item are consumed. It borrows the iterator mutably, leaving later items available when a match is found.",
    closure: "Receives &Item for the test. The result contains Item, not the predicate's temporary reference.",
    empty: "Returns None, as it does when no item matches.",
    example: `let mut iter = vec![2, 5, 8].into_iter();
assert_eq!(iter.find(|x| *x > 4), Some(5));
assert_eq!(iter.next(), Some(8));`,
    related: ["filter", "any", "position", "next"]
  },
  position: {
    signature: "fn position<P>(&mut self, predicate: P) -> Option<usize>\nwhere Self: Sized, P: FnMut(Self::Item) -> bool",
    behavior: "Returns the first matching item's zero-based position in the remaining iterator. It stops after the match and mutably borrows the iterator. The index is not necessarily the original source position.",
    closure: "Receives Item by value, rather than &Item as find does.",
    empty: "Returns None, as it does when no item matches.",
    example: `let mut iter = vec![2, 5, 8].into_iter();
assert_eq!(iter.next(), Some(2));
assert_eq!(iter.position(|x| x == 8), Some(1));`,
    related: ["find", "enumerate", "any"]
  },
  next: {
    signature: "fn next(&mut self) -> Option<Self::Item>",
    behavior: "The one required method of Iterator. Advances the iterator once and returns Some(item), or None when no item is produced. It borrows the iterator mutably so another call can continue from its new position.",
    empty: "The finite collection iterators in this editor return None after exhaustion.",
    caution: "One next() at the end of a filtered pipeline can require many upstream pulls. Iterator in general may resume after None; FusedIterator guarantees that subsequent calls stay None.",
    example: `let mut iter = vec![2, 5].into_iter();
assert_eq!(iter.next(), Some(2));
assert_eq!(iter.next(), Some(5));
assert_eq!(iter.next(), None);`,
    related: ["take", "find", "last"]
  },
  last: {
    signature: "fn last(self) -> Option<Self::Item>\nwhere Self: Sized",
    behavior: "Takes the iterator by value and returns its final yielded item. The relevant sequence is the one produced by all preceding adapters, so filtering, limiting, or expanding can change the result.",
    empty: "Returns None. Otherwise returns Some(last_item).",
    caution: "A genuinely unbounded iterator has no last item. A double-ended iterator can also expose next_back(), which has different receiver and traversal behavior.",
    example: `let last = vec![2, 5, 8].into_iter()
    .filter(|x| *x % 2 == 0).last();
assert_eq!(last, Some(8));`,
    related: ["next", "take", "min", "max"]
  },
  min: {
    signature: "fn min(self) -> Option<Self::Item>\nwhere Self: Sized, Self::Item: Ord",
    behavior: "Returns the least item according to Ord. This ordering is numeric for integers and lexicographic for strings, tuples, and vectors. The first item wins when multiple items compare equally minimal.",
    empty: "Returns None. Otherwise returns Some(item).",
    caution: "Ord is required; floating-point types do not implement it because of NaN. Use min_by or min_by_key when choosing a custom comparison or key in Rust.",
    example: `let smallest = vec![7, 2, 5].into_iter().min();
assert_eq!(smallest, Some(2));`,
    related: ["max", "reduce", "collect"]
  },
  max: {
    signature: "fn max(self) -> Option<Self::Item>\nwhere Self: Sized, Self::Item: Ord",
    behavior: "Returns the greatest item according to Ord. Strings, tuples, and vectors use lexicographic ordering. The last item wins when multiple items compare equally maximal.",
    empty: "Returns None. Otherwise returns Some(item).",
    caution: "The order is defined by the item type, not by its visual formatting. Use max_by or max_by_key when a custom comparison or extracted key should determine the maximum.",
    example: `let largest = vec![7, 2, 5].into_iter().max();
assert_eq!(largest, Some(7));`,
    related: ["min", "reduce", "collect"]
  },
  partition: {
    signature: "fn partition<B, F>(self, f: F) -> (B, B)\nwhere Self: Sized, B: Default + Extend<Self::Item>,\n      F: FnMut(&Self::Item) -> bool",
    behavior: "Builds two collections of the same type. Passing items enter the first; failing items enter the second. With Vec destinations, each group retains the relative order of its input items.",
    closure: "Receives &Item and returns bool. Every yielded item is placed in exactly one group.",
    empty: "With Vec destinations, returns ([], []).",
    example: `let groups = vec![1, 2, 3, 4].into_iter()
    .partition::<Vec<_>, _>(|x| *x % 2 == 0);
assert_eq!(groups, (vec![2, 4], vec![1, 3]));`,
    related: ["filter", "collect", "fold"]
  },
  for_each: {
    signature: "fn for_each<F>(self, f: F)\nwhere Self: Sized, F: FnMut(Self::Item)",
    behavior: "Drives the iterator and performs an action for each yielded item. It returns (), not a collection of the closure's results. Takes the iterator by value.",
    closure: "Receives Item by value and returns (). Unlike inspect, for_each is a consuming operation rather than a lazy adapter.",
    empty: "Returns () without calling the closure.",
    example: `let mut total = 0;
vec![2, 5, 3].into_iter().for_each(|x| total += x);
assert_eq!(total, 10);`,
    related: ["inspect", "fold", "collect"]
  }
};

(function () {
  'use strict';
  const R = globalThis.RustLab, Docs = globalThis.RustMethodDocs;
  const $ = id => document.getElementById(id);
  const clone = value => JSON.parse(JSON.stringify(value));
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const adapters = Object.fromEntries(R.adapters.map(d => [d.id,d]));
  const consumers = Object.fromEntries(R.consumers.map(d => [d.id,d]));
  const presets = [
    { id:'empty', label:'Empty — input → collect', config:{
      source:{kind:'numbers',input:'1, 2, 3, 4, 5, 6, 7, 8'},
      stages:[], consumer:{id:'collect',params:{target:'vec'}}
    }},
    { id:'nested', label:'Flatten, filter, and stop early', config:{
      source:{kind:'nested',input:'[[1, 2, 3], [], [4, 5, 6], [7, 8, 9]]'},
      stages:[{id:'flatten',params:{}},{id:'filter',params:{predicate:'even'}},{id:'map',params:{op:'double'}},{id:'take',params:{n:3}}],
      consumer:{id:'collect',params:{target:'vec'}}
    }},
    { id:'words', label:'Filter and number words', config:{
      source:{kind:'words',input:'rust, is, fast, and, fearless'},
      stages:[{id:'filter',params:{predicate:'chars_gt',value:3}},{id:'map',params:{op:'uppercase'}},{id:'enumerate',params:{}}],
      consumer:{id:'collect',params:{target:'vec'}}
    }},
    { id:'options', label:'Skip None and sum the rest', config:{
      source:{kind:'options',input:'[Some(3), None, Some(7), None, Some(2)]'},
      stages:[{id:'filter_map',params:{}}], consumer:{id:'sum',params:{}}
    }},
    { id:'running-total', label:'Running totals below a limit', config:{
      source:{kind:'numbers',input:'2, 3, 5, 7, 11'},
      stages:[{id:'scan',params:{seed:0}},{id:'take_while',params:{predicate:'lt',value:15}}],
      consumer:{id:'collect',params:{target:'vec'}}
    }},
    { id:'results', label:'Stop at the first error', config:{
      source:{kind:'results',input:'[Ok(1), Ok(2), Err("invalid"), Ok(4)]'},
      stages:[], consumer:{id:'collect',params:{target:'result'}}
    }},
    { id:'partition', label:'Split words into two groups', config:{
      source:{kind:'words',input:'rust, swift, ruby, go, python, perl'},
      stages:[], consumer:{id:'partition',params:{predicate:'contains',text:'r'}}
    }}
  ];
  const initialConfig = presets.find(preset=>preset.id==='nested').config;
  const presetCode = new Map(presets.map(preset=>[R.evaluate(preset.config).code,preset.id]));
  const state = {
    config:clone(initialConfig), selected:{kind:'stage',index:0}, pinned:null,
    trace:{active:false,index:0}, picker:null
  };
  let evaluation, editTimer=null, toastTimer=null, modalFocus=null;
  let blockedChange = null;
  let stageDrag = null;
    let playbackTimer = null;
  const storageKey='iterator-atlas-v1';
  const icon = (name, small=false) => '<svg class="icon'+(small?' icon-sm':'')+'" viewBox="0 0 24 24" aria-hidden="true">'+({
    grip:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3"/>',
    close:'<path d="m6 6 12 12M6 18 18 6"/>',
    trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    plus:'<path d="M12 5v14M5 12h14"/>',
    copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>'
  }[name]||'')+'</svg>';

  function validConfig(data) {
    const params=p=>!p||(typeof p==='object'&&!Array.isArray(p));
    return !!(data&&R.sources.some(s=>s.id===data.source?.kind)&&typeof data.source.input==='string'&&data.source.input.length<=5000&&
      Array.isArray(data.stages)&&data.stages.length<=R.limits.stages&&data.stages.every(s=>s&&Object.hasOwn(adapters,s.id)&&params(s.params))&&
      data.consumer&&Object.hasOwn(consumers,data.consumer.id)&&params(data.consumer.params));
  }
  function decode(text) {return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))));}
  function restoredConfig(config) {
    const restored = clone(config);
    // Migrate the former JSON notation only when restoring saved/shared pipelines.
    if (restored.source.kind === 'options') {
      try {
        const values = JSON.parse(restored.source.input);
        if (Array.isArray(values) && values.every(v => v === null || Number.isInteger(v))) {
          R.parseInput(JSON.stringify(values.filter(v => v !== null)), 'numbers');
          restored.source.input = '[' + values.map(v => v === null ? 'None' : 'Some(' + v + ')').join(', ') + ']';
        }
      } catch (_) {}
    }
    return restored;
  }
  function restore() {
    let config=null;
    try {if(location.hash.startsWith('#p='))config=decode(location.hash.slice(3));}catch(_){toast('The pipeline link could not be read.');}
    try {if(!validConfig(config))config=JSON.parse($('initial-state').textContent);}catch(_){}
    try {if(!validConfig(config))config=JSON.parse(localStorage.getItem(storageKey));}catch(_){}
    if(validConfig(config)){state.config=restoredConfig(config);state.selected=config.stages.length?{kind:'stage',index:0}:{kind:'source'};}
  }
  function persist() {try{localStorage.setItem(storageKey,JSON.stringify(state.config));}catch(_){}}
  function observable() {
    globalThis.IteratorAtlasState={config:clone(state.config),result:evaluation.result,error:evaluation.error,traceEvents:evaluation.trace.length,traceIndex:state.trace.index,traceActive:state.trace.active};
  }
  function rememberFocus() {const el=document.activeElement;if(!el?.id)return null;let start=null,end=null;try{start=el.selectionStart;end=el.selectionEnd;}catch(_){}return {id:el.id,start,end};}
  function restoreFocus(saved) {if(!saved)return;const el=$(saved.id);if(!el)return;try{el.focus({preventScroll:true});if(saved.start!==null&&el.setSelectionRange)el.setSelectionRange(saved.start,saved.end);}catch(_){}}
  function commit(mutator,message,{allowInvalid=false}={}) {
    clearTimeout(editTimer);pausePlayback();
    const selected=state.selected,next=clone(state.config);mutator(next);
    const error=R.evaluate(next).error;
    if(error&&!allowInvalid){
      state.selected=selected;
      blockedChange={error,config:next};
      render();
      return false;
    }
    blockedChange=null;state.trace.active=false;state.trace.index=0;state.pinned=null;
    state.config=next;closePicker(false);persist();render();if(message)toast(message);
    return true;
  }
  function renderError() {
    const panel=$('error-panel'),error=blockedChange?.error||evaluation.error;
    const content=$('error-content');
    panel.hidden=!error;
    const html=error?'<strong>'+(blockedChange?'Change not applied':'Check your pipeline')+'</strong><p id="pipeline-error-message">'+(blockedChange?'In the proposed pipeline, ':'')+esc(errorLabel(error,blockedChange?.config||state.config))+' '+esc(error.message)+'</p><p class="error-guidance">'+(blockedChange?'Your pipeline is unchanged. Choose a compatible operation or order.':'Correct the highlighted input or step to continue.')+'</p>':'';
    // Avoid re-announcing an unchanged error on every trace or focus update.
    if(content.innerHTML!==html)content.innerHTML=html;
    $('error-dismiss').hidden=!blockedChange;
  }
  function render() {
    pausePlayback();
    const focus=rememberFocus();evaluation=R.evaluate(state.config);
    if(state.selected.kind==='stage'&&!state.config.stages[state.selected.index])state.selected={kind:'consumer'};
    state.trace.index=Math.min(state.trace.index,evaluation.trace.length);
    renderPipeline();renderCode();renderTrace();
    const preset=presets.find(p=>p.id===presetCode.get(evaluation.code));
    $('load-example').title='Load an example (replaces this pipeline). Current: '+(preset?.label||'Custom pipeline');

    restoreFocus(focus);if(state.pinned)highlight(state.pinned);observable();
  }
  function tokenText(token,type) {return R.formatValue(token.value,token.type||type||'');}
  function tokenHTML(token,type,cls='',active='',text=null) {
    const label=text??tokenText(token,type),origins=token.origins||[];
    const positions=origins.filter(v=>typeof v==='number').map(v=>v+1);
    const title=label+(positions.length?' · source position'+(positions.length===1?' ':'s ')+positions.join(', '):' · added iterator')+' · click to pin';
    return '<button type="button" class="token '+cls+(active&&active===token.id?' active-token':'')+'" data-origins="'+esc(JSON.stringify(origins))+'" data-token-id="'+esc(token.id||'')+'" title="'+esc(title)+'" aria-label="'+esc(title)+'" aria-pressed="false">'+esc(label)+'</button>';
  }
  function tokensHTML(tokens,type,cls='',active='',empty='∅',interactive=true) {
    if(!tokens?.length)return '<span class="empty-tokens">'+esc(empty)+'</span>';
    const visible=tokens.slice(0,40);
    const html=visible.map(t=>interactive?tokenHTML(t,type,cls,active):'<span class="token '+cls+'">'+esc(tokenText(t,type))+'</span>').join('');
    return html+(tokens.length>40?'<span class="control-help">+'+(tokens.length-40)+' more</span>':'');
  }
  function resultHTML() {
    const result = evaluation.result;
    if (!result) return '—';
    if (evaluation.terminal.id === 'partition') {
      return '(' + result.groups.map(group => '[' + group.map(token =>
        tokenHTML(token, evaluation.lastType, 'yielded result-token')
      ).join(', ') + ']').join(', ') + ')';
    }
    if (evaluation.terminal.id !== 'collect' || (evaluation.terminal.params.target === 'result' && Object.hasOwn(result.value, 'Err'))) {
      return result.resultToken
        ? tokenHTML(result.resultToken, result.type, 'yielded result-token')
        : '<span class="token yielded result-token">' + esc(result.display) + '</span>';
    }
    const target = evaluation.terminal.params.target;
    const string = target === 'string';
    const [open, close] = string ? ['"', '"'] : target === 'btreeset' ? ['{', '}'] : target === 'result' ? ['Ok([', '])'] : ['[', ']'];
    return open + result.tokens.map(token => tokenHTML(token, evaluation.lastType, 'yielded result-token', '',
      string ? R.formatValue(token.value, token.type).slice(1, -1) : null
    )).join(string ? '' : ', ') + close;
  }
  function eventsAt(index,kind) {return evaluation.trace.slice(0,state.trace.index).filter(e=>e.stageIndex===index&&e.kind===kind);}
  function eventTokens(events) {return events.map(e=>({value:e.value,type:e.type,origins:e.origins,id:e.tokenId}));}
  function fieldHTML(param,value,context) {
    const id=context.picker?'picker-param-'+param.key:context.index==='consumer'?'consumer-param-'+param.key:'stage-'+context.index+'-param-'+param.key;
    const attributes=context.picker?'data-picker-param="'+param.key+'"':'data-param="'+param.key+'" data-stage-index="'+context.index+'"';
    let control;
    if(param.type==='select'){
      const valid=param.options.some(o=>String(o.value)===String(value));
      control='<select id="'+id+'" '+attributes+'>'+(!valid?'<option value="" disabled selected>Choose an option…</option>':'')+param.options.map(o=>'<option value="'+esc(o.value)+'" '+(String(o.value)===String(value)?'selected':'')+'>'+esc(o.label)+'</option>').join('')+'</select>';
    }else{
      control='<input id="'+id+'" '+attributes+' type="'+param.type+'" value="'+esc(value)+'" '+(param.min!==undefined?'min="'+param.min+'" ':'')+(param.max!==undefined?'max="'+param.max+'" ':'')+(param.type==='number'?'step="1" ':'')+'autocomplete="off" spellcheck="false">';
    }
    return '<div class="control-field"><label for="'+id+'">'+esc(param.label)+'</label>'+control+'</div>';
  }
  function paramsHTML(method,type,index,picker=false) {
    const params=R.getParams(method.id,type,method.params||{}).filter(p=>!p.hidden);
    return params.map(p=>fieldHTML(p,method.params?.[p.key]??p.default,{index,picker})).join('');
  }
  function gapHTML(index) {
    if(state.config.stages.length>=R.limits.stages)return '';
    return '<div class="insert-gap '+(index===state.config.stages.length?'is-last':'')+'"><button id="insert-'+index+'" class="insert-btn" data-insert="'+index+'" aria-label="Add an adapter'+(index?' after stage '+index:' before the first stage')+'" aria-haspopup="dialog" aria-controls="picker" aria-expanded="false" title="Add an adapter"><span class="insert-plus" aria-hidden="true">+</span></button></div>';
  }
  function renderPipeline() {
    finishStageDrag(false);
    hideHelp();
    const trace=state.trace.active,current=state.trace.index?evaluation.trace[state.trace.index-1]:null;
    const source=R.sources.find(s=>s.id===state.config.source.kind)||R.sources[0];
    const sourceType=source.itemType,readIds=new Set(eventsAt(-1,'yield').map(e=>e.tokenId));
    const error=evaluation.error;
    renderError();
    let html='<section class="stage source-stage '+(state.selected.kind==='source'?'selected ':'')+(trace&&current?.stageIndex===-1?'trace-active':'')+'" id="stage-source" data-linked-stage="source">';
    html+='<div class="stage-head"><button class="stage-selector" id="select-source" data-select-stage="source" aria-pressed="'+(state.selected.kind==='source')+'"><span class="stage-title">Input</span></button><span class="stage-type">Vec&lt;'+esc(sourceType)+'&gt;</span></div>';
    html+='<div class="source-controls"><select id="source-kind" class="source-select" aria-label="Source data type">'+R.sources.map(s=>'<option value="'+s.id+'" '+(s.id===source.id?'selected':'')+'>'+s.label+'</option>').join('')+'</select><input id="source-input" class="source-input" value="'+esc(state.config.source.input)+'" placeholder="'+esc(source.placeholder)+'" aria-label="Example input values" autocomplete="off" spellcheck="false" maxlength="5000"></div>';
    html+='<div class="tokens">'+(evaluation.source.tokens.length?evaluation.source.tokens.map(t=>tokenHTML(t,sourceType,trace?(readIds.has(t.id)?'yielded':'pending'):'',current?.tokenId)).join(''):'<span class="empty-tokens">'+(error?.stageIndex===-1?'Check the input':'[]')+'</span>')+'</div>';
    html+='<p class="source-note"><code>.into_iter()</code> yields <code>'+esc(sourceType)+'</code>'+'</p></section>'+gapHTML(0);
    state.config.stages.forEach((stage,index)=>{
      const row=evaluation.stages[index],selected=state.selected.kind==='stage'&&state.selected.index===index;
      const output=trace?eventTokens(eventsAt(index,'yield')):(row?.tokens||[]);
      const removed=trace?eventTokens(eventsAt(index,'drop')):(row?.removed||[]);
      const typeIn=row?.typeIn||evaluation.stages[index-1]?.typeOut||sourceType;
      const label=row?.rust||'.'+stage.id+'(…)';
      const fields=selected?paramsHTML(stage,typeIn,index):'';
      const without=clone(state.config);without.stages.splice(index,1);
      const removalError=R.evaluate(without).error;
      const handle='<button type="button" class="stage-drag-handle" id="drag-stage-'+index+'" data-drag-stage="'+index+'" aria-label="Move '+stage.id+' at stage '+(index+1)+'" title="Drag to reorder, or use the up and down arrow keys" '+(state.config.stages.length<2?'disabled':'')+'><span class="drag-dots" aria-hidden="true"></span></button>';
      html+='<section class="stage '+(selected?'selected ':'')+(trace&&current?.stageIndex===index?'trace-active ':'')+'" id="stage-'+index+'" data-stage-row="'+index+'" data-linked-stage="'+index+'">'+handle+'<div class="stage-head adapter-head"><div class="adapter-controls"><button class="stage-selector" id="select-stage-'+index+'" data-select-stage="'+index+'" aria-label="Change '+stage.id+' at stage '+(index+1)+'" aria-haspopup="dialog" aria-controls="picker" aria-expanded="false"><span class="stage-icon">'+(index+1)+'</span><code class="stage-title" title="'+esc(label)+'">'+esc(label)+'</code></button>'+fields+'</div><span class="stage-type" title="Output Item">'+esc(row?.typeOut||'?')+'</span><div class="stage-actions"><button class="icon-btn" data-remove="'+index+'" aria-label="Remove '+stage.id+' at stage '+(index+1)+'" '+(removalError?'aria-disabled="true" ':'')+'title="'+esc(removalError?'Cannot remove: '+removalError.message:'Remove adapter')+'">'+icon('trash',true)+'</button></div></div>';
      html+='<div class="tokens">'+tokensHTML(output,row?.typeOut,'yielded',current?.tokenId,trace?'No items requested yet':row?'∅':'Type mismatch')+'</div>';
      if(removed.length)html+='<div class="removed"><span class="removed-label">not yielded</span>'+tokensHTML(removed,typeIn,'dropped',current?.tokenId)+'</div>';
      if(!trace&&row?.previewError)html+='<p class="stage-error">Preview stopped: '+esc(row.previewError)+'</p>';
      if(!trace&&row?.previewTruncated)html+='<p class="control-help">Preview limited to '+R.limits.preview+' items.</p>';

      html+='</section>'+gapHTML(index+1);
    });
    const n=state.config.stages.length,selected=state.selected.kind==='consumer',done=eventsAt(n,'stop').length>0;
    const consumed=eventTokens(eventsAt(n,'consume'));
    const resultVisible=!trace||done;
    html+='<section class="stage consumer-stage '+(selected?'selected ':'')+(trace&&current?.stageIndex===n?'trace-active':'')+'" id="stage-consumer" data-linked-stage="consumer"><div class="stage-head"><button class="stage-selector" id="select-consumer" data-select-stage="consumer" aria-label="Change consuming operation" aria-haspopup="dialog" aria-controls="picker" aria-expanded="false"><code class="stage-title" title="'+esc(evaluation.terminal?.rust||state.config.consumer.id)+'">'+esc(evaluation.terminal?.rust||'.'+state.config.consumer.id+'(…)')+'</code></button></div>';
    if(trace&&!done)html+='<div class="tokens">'+tokensHTML(consumed,evaluation.lastType,'yielded',current?.tokenId,'Waiting for the consumer')+'</div>';
    html+='<div class="result-value" id="result-value" aria-live="'+(trace?'off':'polite')+'">'+(error?'—':resultVisible?resultHTML():'…')+'</div><div class="result-type">'+esc(evaluation.result?.type||evaluation.terminal?.type||'')+'</div>';
    if(evaluation.result){const r=evaluation.result;html+='<p class="result-caption">'+(resultVisible?r.consumedCount+' item'+(r.consumedCount===1?'':'s')+' received'+(r.shortCircuit?' · short-circuited':'') : consumed.length+' item'+(consumed.length===1?'':'s')+' received so far')+'</p>';}
    if(selected){const fields=paramsHTML(state.config.consumer,evaluation.lastType,'consumer');if(fields)html+='<div class="stage-params">'+fields+'</div>';}
    html+='</section>';$('pipeline').innerHTML=html;
    if(error){
      const target=error.stageIndex<0?$('stage-source'):error.stageIndex>=state.config.stages.length?$('stage-consumer'):$('stage-'+error.stageIndex);
      target?.classList.add('has-error');
      target?.querySelectorAll('input,select').forEach(el=>{el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby','pipeline-error-message');});
    }
    if(state.pinned)highlight(state.pinned);
  }
  function errorLabel(error,config=state.config) {if(error.stageIndex<0)return 'Input:';return error.stageIndex>=config.stages.length?'Consumer .'+config.consumer.id+'():':'Step '+(error.stageIndex+1)+' .'+config.stages[error.stageIndex].id+'():';}
  function syntax(code) {
    const re=/(\/\/[^\n]*|"(?:\\.|[^"\\])*"|\b(?:fn|let|mut|if|else|use|where|for|in|return)\b|\b\d+(?:_i32|_usize)?\b)/g;let cursor=0,out='',m;
    while((m=re.exec(code))){out+=esc(code.slice(cursor,m.index));const text=m[0],cls=text.startsWith('//')?'comment':text.startsWith('"')?'string':/^\d/.test(text)?'number':'keyword';out+='<span class="syntax-'+cls+'">'+esc(text)+'</span>';cursor=m.index+text.length;}
    return out+esc(code.slice(cursor));
  }
  function codeWithHelp(code) {
    let index = 0;
    return code.split('\n').map(line => {
      let stage = null, name = null;
      if (line.startsWith('    let input:')) stage = 'source';
      else if (line.trim().startsWith('.into_iter()')) { stage = 'source'; name = 'into_iter'; }
      else if (line.startsWith('        .') && index < state.config.stages.length) {
        stage = String(index); name = state.config.stages[index++].id;
      } else if (line.startsWith('    let result = iter')) { stage = 'consumer'; name = state.config.consumer.id; }
      let html = syntax(line);
      if (name) {
        const at = line.indexOf('.' + name) + 1;
        html = syntax(line.slice(0, at)) + '<button type="button" class="code-method" data-doc-method="' + name + '" data-select-context="' + stage + '" aria-haspopup="dialog" aria-controls="modal" aria-label="Documentation for ' + name + '">' + name + '</button>' + syntax(line.slice(at + name.length));
      }
      return '<span class="code-line"' + (stage === null ? '' : ' data-linked-stage="' + stage + '"') + '>' + html + '</span>';
    }).join('\n');
  }
  function renderCode() {$('rust-code').innerHTML=codeWithHelp(evaluation.code||'// Resolve the input or type issue\n// to generate the Rust example.');$('copy-code-btn').disabled=!evaluation.code;}
  function methodContext(anchor) {
    if (anchor.dataset.pick && state.picker?.preview) return state.picker.preview.context;
    const stage = anchor.dataset.selectStage ?? anchor.dataset.selectContext;
    const id = anchor.dataset.docMethod || (stage === 'source' ? 'source' : stage === 'consumer'
      ? state.config.consumer.id : state.config.stages[Number(stage)]?.id);
    if (!id) return null;
    const source = id === 'source' || id === 'into_iter';
    const row = stage !== undefined && !source && stage !== 'consumer' ? evaluation.stages[Number(stage)] : null;
    const def = adapters[id] || consumers[id];
    return { id: source ? 'source' : id, name: source ? 'into_iter' : id, source,
      consumer: !!consumers[id],
      typeIn: source ? 'Vec<' + evaluation.source.type + '>' : row?.typeIn || (consumers[id] ? evaluation.lastType : 'Item'),
      typeOut: source ? evaluation.source.type : row?.typeOut || (consumers[id] ? evaluation.terminal?.type : 'See signature'),
      docs: source ? 'https://doc.rust-lang.org/std/iter/trait.IntoIterator.html' : def?.docs };
  }
  function renderDocs(ctx, full=false) {
    const meta=Docs[ctx.id],def=adapters[ctx.id]||consumers[ctx.id];if(!meta)return '';
    if (!full) return '<strong><code>.'+esc(ctx.name)+'()</code></strong><p>'+esc(def?.summary||'Turn the input into an iterator.')+'</p><button class="text-btn" id="more-docs">Read more</button>';
    let html='<div class="doc-header"><h2 class="doc-title list-row-title">.'+esc(ctx.name)+'()</h2><a href="'+esc(ctx.docs)+'" target="_blank" rel="noopener noreferrer">Rust docs</a></div>';
    html+='<p class="doc-summary">'+esc(meta.behavior||def?.detail||'')+'</p><dl class="doc-facts"><div><dt>'+(ctx.source?'Source type':'Input Item')+'</dt><dd><code>'+esc(ctx.typeIn)+'</code></dd></div><div><dt>'+(ctx.consumer?'Returns':'Output Item')+'</dt><dd><code>'+esc(ctx.typeOut)+'</code></dd></div><div><dt>Receiver</dt><dd><code>'+esc(ctx.consumer?def.receiver||'self':'self')+'</code></dd></div></dl>';
    html+='<pre class="doc-signature"><code>'+esc(meta.signature)+'</code></pre>';
    if(meta.closure)html+='<h3 class="doc-section">Closure</h3><p class="doc-detail">'+esc(meta.closure)+'</p>';
    if(meta.empty)html+='<h3 class="doc-section">Empty input</h3><p class="doc-detail">'+esc(meta.empty)+'</p>';
    if(meta.caution)html+='<h3 class="doc-section">Notes</h3><p class="doc-detail">'+esc(meta.caution)+'</p>';
    if(meta.example)html+='<details class="doc-example-details"><summary>Example</summary><pre class="doc-example"><code>'+syntax(meta.example)+'</code></pre></details>';
    if(meta.related?.length)html+='<div class="doc-seealso"><span>See also</span> '+meta.related.map(id=>'<a href="https://doc.rust-lang.org/std/iter/trait.Iterator.html#method.'+esc(id)+'" target="_blank" rel="noopener noreferrer"><code>'+esc(id)+'</code></a>').join(' ')+'</div>';
    return html;
  }

  let entryHighlight = true;
  let releasedStage = null;
  function highlightStage(stage) {
    stage = stage ?? (entryHighlight ? 'source' : null);
    if(stage===releasedStage)stage=null;
    else releasedStage=null;
    document.querySelectorAll('.iterator-atlas [data-linked-stage]').forEach(el => {
      el.classList.toggle('linked-highlight', stage !== null && el.dataset.linkedStage === stage);
    });
  }
  function linkedStage(target) { return target?.closest?.('[data-linked-stage]')?.dataset.linkedStage ?? null; }
  for (const type of ['pointerover', 'focusin']) document.addEventListener(type, event => {
    if (stageDrag?.active) return;
    const stage=linkedStage(event.target);
    if(stage!==null)entryHighlight=false;
    highlightStage(stage);
  });
  for (const type of ['pointerdown', 'keydown']) document.addEventListener(type, event => {
    entryHighlight=false;
    if(type==='keydown')releasedStage=null;
    if(stageDrag)return;
    highlightStage(linkedStage(event.target));
  });
  for (const type of ['pointerout', 'focusout']) document.addEventListener(type, event => {
    if (linkedStage(event.target) !== null) highlightStage(linkedStage(event.relatedTarget));
  });

  function renderTrace() {
    const t=state.trace,current=t.index?evaluation.trace[t.index-1]:null,done=t.index>=evaluation.trace.length&&evaluation.trace.length>0;
    if(done||evaluation.error||!evaluation.trace.length)pausePlayback();
    const playing=playbackTimer!==null,play=$('trace-play');
    play.disabled=!!evaluation.error||!evaluation.trace.length;
    play.setAttribute('aria-label',playing?'Pause':'Play');
    play.title=playing?'Pause automatic stepping':'Automatically step through the iterator';
    play.querySelector('.action-label').textContent=playing?'Pause':'Play';
    play.querySelector('path').setAttribute('d',playing?'M8 5v14M16 5v14':'m8 5 11 7-11 7Z');
    $('trace-forward').disabled=done||!!evaluation.error||!evaluation.trace.length;
    $('trace-backward').disabled=t.index===0||!!evaluation.error;
    $('trace-start').disabled=t.index===0||!!evaluation.error;

    const activeStage=!t.active||!current?null:current.stageIndex===-1?'source':current.stageIndex===state.config.stages.length?'consumer':String(current.stageIndex);
    $('rust-code').querySelectorAll('[data-linked-stage]').forEach(el=>el.classList.toggle('trace-active',el.dataset.linkedStage===activeStage));
    observable();
  }
  function traceFrame() {renderPipeline();renderTrace();}
  function pausePlayback() {clearTimeout(playbackTimer);playbackTimer=null;}
  function togglePlayback() {
    if(playbackTimer!==null){pausePlayback();renderTrace();return;}
    if(evaluation.error||!evaluation.trace.length)return;
    if(state.trace.index>=evaluation.trace.length)state.trace.index=0;
    function tick() {
      playbackTimer=setTimeout(tick,800);
      step(1,true);
    }
    tick();
  }
  function step(direction,automatic=false) {
    if(!automatic)pausePlayback();
    if(evaluation.error||!evaluation.trace.length)return;
    closePicker(false);
    state.trace.active=true;
    state.trace.index=Math.max(0,Math.min(evaluation.trace.length,state.trace.index+direction));
    traceFrame();
  }
  function exitTrace() {pausePlayback();state.trace.active=false;state.trace.index=0;traceFrame();}
  function selectStage(value) {state.selected=value==='source'?{kind:'source'}:value==='consumer'?{kind:'consumer'}:{kind:'stage',index:Number(value)};renderPipeline();}

  function insertionContext(at) {
    const prefix=clone(state.config);prefix.stages=prefix.stages.slice(0,at);prefix.consumer=R.makeConsumer('collect');
    const result=R.evaluate(prefix);
    const structural=result.error&&['input','type','configuration'].includes(result.error.kind);
    return {config:prefix,result,type:result.lastType,blocked:structural?result.error.message:null};
  }
  function openPicker(kind,at,anchor,replace=false) {
    hideHelp();
    clearTimeout(editTimer);state.trace.active=false;state.trace.index=0;render();
    if(kind==='adapters'&&!replace&&state.config.stages.length>=R.limits.stages){toast('This model supports up to '+R.limits.stages+' adapters.');return;}
    const prefix=insertionContext(at);
    const current=kind==='consumers'?state.config.consumer:replace?state.config.stages[at]:null;
    state.picker={kind,at,replace,anchorId:anchor.id,query:'',activeId:current?.id||null,draft:current?clone(current):null,prefix,preview:null};
    $('picker').hidden=false;$('picker').setAttribute('aria-label',kind==='adapters'?(replace?'Replace adapter':'Add an adapter'):'Choose a consuming operation');
    $('picker-search').value='';$('picker-search').placeholder=kind==='adapters'?'Search adapters…':'Search consumers…';
    $('picker-search').setAttribute('aria-label',kind==='adapters'?'Search adapters':'Search consuming operations');
    $('picker-search').setAttribute('aria-expanded','true');
    const liveAnchor=$(anchor.id);if(liveAnchor)liveAnchor.setAttribute('aria-expanded','true');
    renderPickerList();positionPicker();$('picker-search').focus();
  }
  function candidates() {
    const p=state.picker;if(!p)return [];
    const list=p.kind==='adapters'?R.adapters:R.consumers,q=p.query.toLowerCase().trim().replace(/^\./,'').replace(/\(\)$/,'');
    return list.filter(d=>(d.id+' '+d.category+' '+d.summary+' '+d.detail).toLowerCase().includes(q)).map(d=>({def:d,...availability(d.id)})).sort((a,b)=>Number(b.ok)-Number(a.ok));
  }
  function availability(id) {
    const p=state.picker;if(p.prefix.blocked)return {ok:false,reason:p.prefix.blocked};
    return p.kind==='adapters'?R.canAdd(id,p.prefix.type):R.canConsume(id,p.prefix.type);
  }
  function renderPickerList() {
    const p=state.picker,items=candidates();
    if(!items.some(x=>x.def.id===p.activeId)){p.activeId=items[0]?.def.id||null;p.draft=null;}
    $('picker-list').innerHTML=items.map(({def,ok,reason})=>'<button type="button" tabindex="-1" class="picker-option '+(p.activeId===def.id?'active ':'')+(!ok?'incompatible':'')+'" role="option" id="picker-option-'+def.id+'" data-pick="'+def.id+'" aria-selected="'+(p.activeId===def.id)+'" '+(!ok?'aria-disabled="true" ':'')+'title="'+esc(ok?def.summary:reason)+'"><code class="picker-method">.'+esc(def.name)+'()</code><span class="picker-summary">'+esc(def.summary)+'</span>'+(!ok?'<span class="picker-meta">Needs a different input type</span>':'')+'</button>').join('')||'<p class="preview-empty">No matching methods.</p>';
    if(p.activeId)selectCandidate(p.activeId);else{$('picker-preview').innerHTML='<p class="preview-empty">Try a method name or an operation, such as “keep” or “sum”.</p>';$('picker-add').disabled=true;$('picker-hint').textContent='Esc to close';$('picker-search').removeAttribute('aria-activedescendant');p.preview=null;}
  }
  function selectCandidate(id) {
    const p=state.picker;if(!p)return;
    if(p.activeId!==id||!p.draft){p.activeId=id;p.draft=p.kind==='adapters'?R.makeStage(id,p.prefix.type):R.makeConsumer(id,p.prefix.type);}
    $('picker-list').querySelectorAll('[data-pick]').forEach(el=>{const selected=el.dataset.pick===id;el.classList.toggle('active',selected);el.setAttribute('aria-selected',String(selected));});
    $('picker-search').setAttribute('aria-activedescendant','picker-option-'+id);renderPickerPreview();
  }
  function renderPickerPreview() {
    const p=state.picker;if(!p?.draft)return;
    const focus=rememberFocus(),def=(p.kind==='adapters'?adapters:consumers)[p.activeId],allowed=availability(p.activeId);
    let row=null,full=null,local=null;
    const hypothetical=clone(state.config);
    if(allowed.ok){
      if(p.kind==='adapters'){
        const localConfig=clone(p.prefix.config);localConfig.stages.push(clone(p.draft));local=R.evaluate(localConfig);row=local.stages[p.at];
        hypothetical.stages.splice(p.at,p.replace?1:0,clone(p.draft));
      }else hypothetical.consumer=clone(p.draft);
      full=R.evaluate(hypothetical);
    }
    const configError=local?.error&&['input','configuration','type'].includes(local.error.kind)&&local.error.stageIndex===p.at;
    const pipelineError=!!full?.error;
    p.preview={context:{id:def.id,name:def.name,typeIn:p.prefix.type,typeOut:p.kind==='adapters'?row?.typeOut||'?':full?.result?.type||full?.terminal?.type||'?',consumer:p.kind==='consumers',docs:def.docs},row,full,canAdd:allowed.ok&&!configError&&!pipelineError};
    const inputTokens=p.at?p.prefix.result.stages[p.at-1]?.tokens||[]:p.prefix.result.source.tokens;
    let html='<h3 class="preview-title"><code>.'+esc(def.name)+'()</code></h3><p class="preview-summary">'+esc(def.summary)+'</p>';
    html+='<div class="preview-types"><span>Item <code>'+esc(p.prefix.type)+'</code></span><span>'+(p.kind==='adapters'?'Yields':'Returns')+' <code>'+esc(p.preview.context.typeOut)+'</code></span></div>';
    if(full?.error)html+='<p class="preview-warning" role="status"><strong>Cannot apply this change.</strong> '+esc(errorLabel(full.error,hypothetical))+' '+esc(full.error.message)+'</p>';
    if(allowed.ok){
      const fields=paramsHTML(p.draft,p.prefix.type,p.at,true);if(fields)html+='<div class="picker-params">'+fields+'</div>';
      if(p.kind==='adapters'){
        html+='<div class="preview-label">Input at this point</div><div class="tokens">'+tokensHTML(inputTokens,p.prefix.type,'','', '∅',false)+'</div><div class="preview-label">Would yield</div><div class="tokens">'+tokensHTML(row?.tokens||[],row?.typeOut,'yielded','','∅',false)+'</div>';
        if(row?.previewError)html+='<p class="preview-warning">'+esc(row.previewError)+'</p>';
        if(row?.previewTruncated)html+='<p class="control-help">Preview capped at '+R.limits.preview+' items.</p>';
        if(row?.rust)html+='<pre class="preview-code"><code>'+esc(row.rust)+'</code></pre>';
      }
      if(!full?.error&&full?.result)html+='<div class="preview-result"><span class="preview-label">Pipeline result</span><code>'+esc(full.result.display)+'</code><span class="result-type">'+esc(full.result.type)+'</span></div>';
    }else html+='<p class="preview-warning">'+esc(allowed.reason)+'</p>';
    html+='<p class="control-help">'+esc((Docs[def.id]?.closure)||def.detail)+'</p>';
    $('picker-preview').innerHTML=html;$('picker-add').disabled=!p.preview.canAdd;
    $('picker-add').textContent=(p.kind==='adapters'?(p.replace?'Use ':'Add '):'Use ')+def.name;
    $('picker-hint').textContent=p.kind==='adapters'&&!p.replace?'Enter to add · Esc to close':'Enter to use · Esc to close';
    restoreFocus(focus);positionPicker();
  }
  function positionPicker() {
    if(!state.picker||$('picker').hidden)return;
    const el=$('picker');
    if(window.innerWidth<=720){el.style.position='fixed';el.style.left='12px';el.style.right='12px';el.style.top='auto';el.style.bottom='12px';return;}
    const anchor=$(state.picker.anchorId);if(!anchor)return;
    const rect=anchor.getBoundingClientRect(),width=el.offsetWidth;
    el.style.position='absolute';el.style.right='auto';el.style.bottom='auto';
    el.style.left=window.scrollX+Math.max(16,Math.min(rect.left,window.innerWidth-width-16))+'px';
    el.style.top=window.scrollY+rect.bottom+8+'px';
  }
  function closePicker(restore=true) {
    hideHelp();
    const p=state.picker;state.picker=null;$('picker').hidden=true;$('picker-search').setAttribute('aria-expanded','false');
    if(p){const anchor=$(p.anchorId);anchor?.setAttribute('aria-expanded','false');if(restore&&anchor)anchor.focus({preventScroll:true});}
  }
  function applyCandidate() {
    const p=state.picker;if(!p?.preview?.canAdd)return;
    const draft=clone(p.draft),at=p.at,kind=p.kind,replace=p.replace;
    commit(config=>{if(kind==='adapters'){config.stages.splice(at,replace?1:0,draft);state.selected={kind:'stage',index:at};}else{config.consumer=draft;state.selected={kind:'consumer'};}});
    $(kind==='adapters'?'select-stage-'+at:'select-consumer')?.focus({preventScroll:true});
  }
  function readControl(el) {return el.type==='number'?(el.value===''?'':Number(el.value)):el.value;}
  function editParam(el) {
    const key=el.dataset.param,index=el.dataset.stageIndex,value=readControl(el);
    const method=index==='consumer'?state.config.consumer:state.config.stages[Number(index)];if(!method||method.params?.[key]===value)return;
    commit(config=>{const m=index==='consumer'?config.consumer:config.stages[Number(index)];m.params={...m.params,[key]:value};},null,{allowInvalid:el.tagName!=='SELECT'});
  }
  function editPickerParam(el) {
    if(!state.picker)return;state.picker.draft.params={...state.picker.draft.params,[el.dataset.pickerParam]:readControl(el)};renderPickerPreview();
  }
  function highlight(origins) {
    const set=new Set((origins||[]).map(String));
    $('pipeline').querySelectorAll('[data-origins]').forEach(el=>{const hit=JSON.parse(el.dataset.origins).some(v=>set.has(String(v)));el.classList.toggle('highlighted',!!origins&&hit);el.classList.toggle('pinned',!!state.pinned&&hit);el.classList.toggle('dimmed',!!origins&&!hit);el.setAttribute('aria-pressed',String(!!state.pinned&&hit));});
  }
  function toast(message) {clearTimeout(toastTimer);$('toast').textContent=message;$('toast').classList.add('show');toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800);}
  async function copyText(text,message) {
    try{await navigator.clipboard.writeText(text);toast(message);return true;}catch(_){
      const field=document.createElement('textarea');field.value=text;field.style.cssText='position:fixed;opacity:0';document.body.append(field);field.select();let ok=false;try{ok=document.execCommand('copy');}catch(_){}field.remove();if(ok)toast(message);return ok;
    }
  }
  function openModal(title,content) {pausePlayback();closePicker(false);finishStageDrag(false);modalFocus=document.activeElement;$('modal-title').textContent=title;$('modal-body').innerHTML=content;$('modal').hidden=false;document.body.style.overflow='hidden';$('modal-close').focus();renderTrace();}
  function closeModal() {$('modal').hidden=true;document.body.style.overflow='';if(modalFocus?.isConnected)modalFocus.focus({preventScroll:true});}
  function showExamples() {
    const current=presetCode.get(evaluation.code);
    const html='<p>Choose an example to replace the current pipeline.</p><div class="example-list">'+presets.map(preset=>{
      const config=preset.config, source=R.sources.find(s=>s.id===config.source.kind);
      const chain=config.stages.map(stage=>'.'+stage.id+'()').concat('.'+config.consumer.id+'()').join(' → ');
      return '<button class="example-option" data-load-preset="'+preset.id+'"'+(current===preset.id?' aria-current="true"':'')+'><strong>'+esc(preset.label)+'</strong><span>'+esc(source.label)+' · '+esc(chain)+'</span></button>';
    }).join('')+'</div>';
    openModal('Load example',html);
  }
  function showCode() {openModal('Rust','<pre class="rust-code"><code>'+syntax(evaluation.code)+'</code></pre><div class="modal-actions"><a class="button" href="https://play.rust-lang.org/?version=stable&mode=debug&edition=2021&code='+encodeURIComponent(evaluation.code)+'" target="_blank" rel="noopener noreferrer">Open Rust Playground</a><button class="button" id="modal-copy-code">Copy code</button></div>');}

  document.addEventListener('click',event=>{
    const target=event.target;
    if(target.closest('#more-docs')){const context=helpAnchor&&methodContext(helpAnchor);if(context){const origin=helpAnchor;openModal('.'+context.name+'()',renderDocs(context,true));modalFocus=origin;}return;}
    const example=target.closest('[data-load-preset]');
    if(example){
      const preset=presets.find(p=>p.id===example.dataset.loadPreset);if(!preset)return;
      closeModal();
      commit(c=>{Object.assign(c,clone(preset.config));state.selected=c.stages.length?{kind:'stage',index:0}:{kind:'source'};},'Loaded '+preset.label+'.');
      if(location.hash.startsWith('#p='))history.replaceState(null,'',location.pathname+location.search);
      return;
    }
    if (!target.closest('#method-help,[data-doc-method],[data-select-stage],[data-pick]')) hideHelp();
    if(state.picker&&!target.closest('#picker,[data-insert],#method-help'))closePicker(false);
    const token=target.closest('#pipeline [data-origins]');if(token){const origins=JSON.parse(token.dataset.origins);state.pinned=JSON.stringify(state.pinned)===JSON.stringify(origins)?null:origins;highlight(state.pinned);return;}
    const insert=target.closest('[data-insert]');if(insert){openPicker('adapters',Number(insert.dataset.insert),insert);return;}
    const pick=target.closest('[data-pick]');
    if(pick){
      selectCandidate(pick.dataset.pick);
      applyCandidate();
      return;
    }
    const selected=target.closest('[data-select-stage]');
    if(selected){
      const value=selected.dataset.selectStage;
      selectStage(value);
      if(value!=='source')openPicker(value==='consumer'?'consumers':'adapters',value==='consumer'?state.config.stages.length:Number(value),selected,true);
      return;
    }
    const remove=target.closest('[data-remove]');if(remove){const i=Number(remove.dataset.remove);commit(c=>{c.stages.splice(i,1);state.selected=c.stages.length?{kind:'stage',index:Math.min(i,c.stages.length-1)}:{kind:'consumer'};});return;}

    const button=target.closest('button');if(!button||button.disabled)return;
    switch(button.id){
      case 'error-dismiss':blockedChange=null;renderError();break;
      case 'load-example':showExamples();break;
      case 'picker-close':hideHelp();closePicker();break;
      case 'picker-add':applyCandidate();break;
      case 'trace-start':step(-state.trace.index);break;
      case 'trace-play':togglePlayback();break;
      case 'trace-forward':step(1);break;
      case 'trace-backward':step(-1);break;
      case 'copy-code-btn':case 'modal-copy-code':copyText(evaluation.code,'Rust code copied.').then(ok=>{if(!ok)showCode();});break;
      case 'modal-close':closeModal();break;
    }
  });
  document.addEventListener('change',event=>{
    const el=event.target;clearTimeout(editTimer);
    if(el.id==='source-kind'){const s=R.sources.find(s=>s.id===el.value);commit(c=>{c.source={kind:s.id,input:s.defaultInput};c.stages=[];c.consumer=R.makeConsumer('collect',s.itemType);state.selected={kind:'source'};});}
    else if(el.id==='source-input'){const value=el.value;if(value!==state.config.source.input)commit(c=>{c.source.input=value;},null,{allowInvalid:true});}
    else if(el.dataset.param)editParam(el);
    else if(el.dataset.pickerParam)editPickerParam(el);
  });
  document.addEventListener('input',event=>{
    const el=event.target;
    if(el.id==='picker-search'){state.picker.query=el.value;renderPickerList();}

    else if(el.id==='source-input'){clearTimeout(editTimer);const value=el.value;editTimer=setTimeout(()=>{if(value!==state.config.source.input)commit(c=>{c.source.input=value;},null,{allowInvalid:true});},300);}
    else if(el.dataset.param&&el.tagName!=='SELECT'){clearTimeout(editTimer);const id=el.id;editTimer=setTimeout(()=>{const live=$(id);if(live)editParam(live);},250);}
    else if(el.dataset.pickerParam&&el.tagName!=='SELECT'){clearTimeout(editTimer);const id=el.id;editTimer=setTimeout(()=>{const live=$(id);if(live)editPickerParam(live);},250);}
  });
  $('picker-list').addEventListener('pointerover',event=>{const option=event.target.closest('[data-pick]');if(option&&state.picker?.activeId!==option.dataset.pick&&event.pointerType!=='touch')selectCandidate(option.dataset.pick);});
  $('picker-list').addEventListener('focusin',event=>{const option=event.target.closest('[data-pick]');if(option&&state.picker?.activeId!==option.dataset.pick)selectCandidate(option.dataset.pick);});
  $('pipeline').addEventListener('mouseover',event=>{const token=event.target.closest('[data-origins]');if(token&&!state.pinned)highlight(JSON.parse(token.dataset.origins));});
  $('pipeline').addEventListener('mouseout',event=>{if(!state.pinned&&!event.relatedTarget?.closest?.('[data-origins]'))highlight(null);});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){pausePlayback();renderTrace();}});
  $('pipeline').addEventListener('pointerdown',()=>{pausePlayback();renderTrace();});
  $('pipeline').addEventListener('focusin',event=>{pausePlayback();renderTrace();const token=event.target.closest('[data-origins]');if(token&&!state.pinned)highlight(JSON.parse(token.dataset.origins));});
  $('pipeline').addEventListener('focusout',()=>{if(!state.pinned)highlight(null);});
  function moveStage(from, to) {
    if (from === to || to < 0 || to >= state.config.stages.length) return;
    const name = state.config.stages[from].id;
    return commit(config => {
      const [stage] = config.stages.splice(from, 1);
      config.stages.splice(to, 0, stage);
      state.selected = {kind: 'stage', index: to};
    }, name + ' moved to step ' + (to + 1) + '.');
  }
  function updateStageDrop() {
    const drag = stageDrag;
    const bounds = $('pipeline').getBoundingClientRect();
    let to = null, next = -1;
    const rows = drag.rows.filter(row => row.index !== drag.from);
    if (drag.x >= bounds.left - 24 && drag.x <= bounds.right + 24 && drag.y >= bounds.top - 24 && drag.y <= bounds.bottom + 24) {
      // Hit-test the original positions so animated shifts cannot move the target.
      next = rows.findIndex(row => drag.y + scrollY < row.top + row.height / 2);
      to = next < 0 ? rows.length : next;
    }
    if (to === drag.to) return;
    drag.to = to;
    const invalid=to!==null&&!!drag.invalidMoves[to];
    drag.preview?.classList.toggle('drop-invalid',invalid);
    for (const row of drag.rows) {
      row.el.classList.remove('drop-before', 'drop-after');
      const shift = to === null || invalid ? 0 : row.index > drag.from && row.index <= to ? -10 : row.index < drag.from && row.index >= to ? 10 : 0;
      row.el.style.setProperty('--drag-shift', shift + 'px');
    }
    if (to === null || to === drag.from || invalid) return;
    if (next < 0) rows.at(-1)?.el.classList.add('drop-after');
    else rows[next].el.classList.add('drop-before');
  }
  function animateStageDrag() {
    const drag = stageDrag;
    if (!drag?.active) return;
    const bounds = $('pipeline').getBoundingClientRect();
    if (drag.x >= bounds.left - 24 && drag.x <= bounds.right + 24) {
      const speed = drag.y < 64 ? -12 : drag.y > innerHeight - 64 ? 12 : 0;
      if (speed) window.scrollBy({top: speed, behavior: 'instant'});
    }
    updateStageDrop();
    drag.preview.style.left = Math.max(8, Math.min(drag.x - drag.offsetX, innerWidth - drag.preview.offsetWidth - 8)) + 'px';
    drag.preview.style.top = Math.max(8, Math.min(drag.y - drag.offsetY, innerHeight - drag.preview.offsetHeight - 8)) + 'px';
    drag.frame = requestAnimationFrame(animateStageDrag);
  }
  function finishStageDrag(apply) {
    const drag = stageDrag;
    if (!drag) return;
    stageDrag = null;
    cancelAnimationFrame(drag.frame);
    const positions = drag.active ? drag.rows.map(row => row.el.getBoundingClientRect()) : [];
    const lifted = drag.preview?.getBoundingClientRect();
    drag.preview?.remove();
    for (const row of drag.rows || []) row.el.style.removeProperty('--drag-shift');
    drag.row.classList.remove('dragging');
    $('pipeline').classList.remove('reordering');
    $('pipeline').querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after'));
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
    let moved=false;
    if (apply && drag.active && drag.to !== null && drag.to !== drag.from) {
      moved=moveStage(drag.from, drag.to);

      if (moved&&!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const order = drag.rows.map(row => row.index);
        order.splice(drag.to, 0, order.splice(drag.from, 1)[0]);
        order.forEach((previous, index) => {
          const el = $('stage-' + index), after = el.getBoundingClientRect();
          const before = previous === drag.from ? lifted : positions[previous];
          el.animate([
            {transform: 'translate(' + (before.left - after.left) + 'px, ' + (before.top - after.top) + 'px)', opacity: previous === drag.from ? .9 : 1},
            {transform: 'translate(0, 0)', opacity: 1}
          ], {duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)'});
        });
      }
    }
    if(drag.active){
      const index=moved?drag.to:drag.from;
      const card=$('stage-'+index);
      if(document.activeElement?.matches('[data-drag-stage]'))document.activeElement.blur();
      highlightStage(null);
      releasedStage=String(index);
      if(card&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        const style=getComputedStyle(card);
        card.animate([
          {borderColor:style.getPropertyValue('--accent-line'),boxShadow:'0 0 0 2px '+style.getPropertyValue('--accent-line')},
          {borderColor:style.borderColor,boxShadow:style.boxShadow}
        ],{duration:220,easing:'ease-out'});
      }
    }
  }
  $('pipeline').addEventListener('pointerdown', event => {
    const row=event.target.closest('[data-stage-row]');
    const grip=event.target.closest('[data-drag-stage]');
    if (!row || state.config.stages.length<2 || event.button !== 0 || !event.isPrimary || stageDrag) return;
    // Leave form controls and token clicks alone, and preserve touch scrolling off the grip.
    if (!grip && (event.pointerType==='touch' || event.target.closest('button,input,select,textarea,a,label'))) return;
    const handle=grip||row;
    closePicker(false); hideHelp();highlightStage(null);
    if(grip)grip.focus({preventScroll: true});
    stageDrag = {handle, row, from: Number(row.dataset.stageRow),
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, to: null, active: false,
      invalidMoves:state.config.stages.map((_,to)=>{
        const candidate=clone(state.config),[stage]=candidate.stages.splice(Number(row.dataset.stageRow),1);
        candidate.stages.splice(to,0,stage);return R.evaluate(candidate).error;
      }),
      rows: [...$('pipeline').querySelectorAll('[data-stage-row]')].map(el => {
        el.getAnimations().forEach(animation => animation.cancel());
        const rect = el.getBoundingClientRect();
        return {el, index: Number(el.dataset.stageRow), top: rect.top + scrollY, height: rect.height};
      })};
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  $('pipeline').addEventListener('pointermove', event => {
    const drag = stageDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag.x = event.clientX; drag.y = event.clientY;
    if (!drag.active && Math.hypot(drag.x - drag.startX, drag.y - drag.startY) >= 6) {
      drag.active = true;
      const rect = drag.row.getBoundingClientRect();
      drag.offsetX = drag.startX - rect.left;
      drag.offsetY = drag.startY - rect.top;
      drag.preview = drag.row.cloneNode(true);
      drag.preview.className = 'stage stage-drag-preview';
      drag.preview.removeAttribute('id');
      drag.preview.removeAttribute('data-stage-row');
      drag.preview.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
      drag.preview.setAttribute('aria-hidden', 'true');
      drag.preview.inert = true;
      drag.preview.style.width = rect.width + 'px';
      drag.row.classList.add('dragging');
      $('pipeline').classList.add('reordering');
      document.querySelector('.iterator-atlas').append(drag.preview);
      animateStageDrag();
    }
    if (drag.active) updateStageDrop();
  });
  $('pipeline').addEventListener('pointerup', event => {
    if (stageDrag?.pointerId !== event.pointerId) return;
    stageDrag.x = event.clientX; stageDrag.y = event.clientY;
    if (stageDrag.active) updateStageDrop();
    finishStageDrag(true);
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    $('pipeline').addEventListener(type, event => {
      if (stageDrag?.pointerId === event.pointerId) finishStageDrag(false);
    });
  }
  window.addEventListener('blur', () => finishStageDrag(false));
  window.addEventListener('resize', () => finishStageDrag(false));
  document.addEventListener('keydown',event=>{
    if (stageDrag && event.key === 'Escape') { event.preventDefault(); finishStageDrag(false); return; }
    const handle = event.target.closest('[data-drag-stage]');
    if (handle && !handle.disabled && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const from = Number(handle.dataset.dragStage), to = from + (event.key === 'ArrowUp' ? -1 : 1);
      const moved=moveStage(from, to);
      $('drag-stage-' + (moved?to:from))?.focus({preventScroll: true});
      return;
    }
    if(event.key==='Escape'){if(!$('method-help').hidden){hideHelp();return;}if(!$('modal').hidden)closeModal();else if(state.picker)closePicker();else{state.pinned=null;highlight(null);if(state.trace.active)exitTrace();}return;}
    if(state.picker&&event.target.closest('#picker')){
      if(['ArrowDown','ArrowUp'].includes(event.key)&&(event.target.id==='picker-search'||event.target.closest('#picker-list'))){event.preventDefault();const list=candidates();if(!list.length)return;const index=list.findIndex(x=>x.def.id===state.picker.activeId),next=(index+(event.key==='ArrowDown'?1:-1)+list.length)%list.length;selectCandidate(list[next].def.id);$('picker-option-'+list[next].def.id)?.scrollIntoView({block:'nearest'});return;}
      if(event.key==='Enter'&&(event.target.id==='picker-search'||event.target.closest('#picker-list'))){event.preventDefault();const option=event.target.closest('[data-pick]');if(option&&state.picker.activeId!==option.dataset.pick)selectCandidate(option.dataset.pick);applyCandidate();return;}
    }
    if(!$('modal').hidden&&event.key==='Tab'){const nodes=[...$('modal').querySelectorAll('button:not(:disabled),a,input,select,textarea')],first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
  });
  $('modal').addEventListener('click',event=>{if(event.target===$('modal'))closeModal();});
  window.addEventListener('resize',positionPicker);
  window.addEventListener('scroll',event=>{if(state.picker&&!event.target?.closest?.('#picker'))positionPicker();},true);
  window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#p=')){try{const next=decode(location.hash.slice(3));if(validConfig(next))commit(c=>Object.assign(c,restoredConfig(next)));else toast('Invalid pipeline link.');}catch(_){toast('The pipeline link could not be read.');}}});
  let helpAnchor = null, helpTimer = null;
  const helpSelector = '[data-select-stage],[data-pick],[data-doc-method]';
  function hideHelp() {
    clearTimeout(helpTimer);
    helpAnchor?.removeAttribute('aria-describedby');
    helpAnchor = null;
    $('method-help').hidden = true;
  }
  function positionHelp() {
    if (!helpAnchor?.isConnected) { hideHelp(); return; }
    const box = (helpAnchor.closest('#picker') || helpAnchor).getBoundingClientRect();
    const help = $('method-help');
    help.style.maxHeight = '';
    const width = help.offsetWidth;
    // Prefer beside the method, keeping the hovered item unobscured.
    const left = box.right + 12 + width <= innerWidth ? box.right + 12
      : box.left - width - 12 >= 12 ? box.left - width - 12
      : Math.max(12, Math.min(box.left, innerWidth - width - 12));
    let top = box.top;
    if (left < box.right && left + width > box.left) {
      const above = Math.max(0, box.top - 20), below = Math.max(0, innerHeight - box.bottom - 20);
      const useBelow = below >= above;
      help.style.maxHeight = Math.min(200, useBelow ? below : above) + 'px';
      top = useBelow ? box.bottom + 8 : box.top - help.offsetHeight - 8;
    }
    const height = help.offsetHeight;
    help.style.left = left + 'px';
    help.style.top = Math.max(12, Math.min(top, innerHeight - height - 12)) + 'px';
  }
  function showHelp(anchor) {
    if (stageDrag || !$('modal').hidden || (state.picker && !anchor.closest('#picker'))) return;
    const context = methodContext(anchor);
    if (!context || !Docs[context.id]) return;
    clearTimeout(helpTimer);
    if (helpAnchor === anchor && !$('method-help').hidden) return;
    hideHelp(); helpAnchor = anchor;
    $('help-content').innerHTML=renderDocs(context);
    anchor.setAttribute('aria-describedby', 'help-content');
    $('method-help').hidden = false;
    $('method-help').scrollTop = 0;
    positionHelp();
  }
  function delayHideHelp() {
    clearTimeout(helpTimer);
    helpTimer = setTimeout(hideHelp, 200);
  }
  document.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const anchor = event.target.closest(helpSelector);
    if (anchor) {
      clearTimeout(helpTimer);
      helpTimer=setTimeout(()=>{if(anchor.isConnected)showHelp(anchor);},450);
    } else if (event.target.closest('#method-help')) clearTimeout(helpTimer);
  });
  document.addEventListener('pointerout', event => {
    if (event.target.closest(helpSelector + ',#method-help') &&
        !event.relatedTarget?.closest?.(helpSelector + ',#method-help')) delayHideHelp();
  });
  document.addEventListener('focusin', event => {
    const anchor = event.target.closest(helpSelector);
    if (anchor) showHelp(anchor);
    else if (!event.target.closest('#method-help')) hideHelp();
  });
  document.addEventListener('click', event => {
    if (event.target.closest('#help-close')) { hideHelp(); return; }
    const anchor=event.target.closest('[data-doc-method]');
    if(anchor){const context=methodContext(anchor);if(context)openModal('.'+context.name+'()',renderDocs(context,true));}
  });
  window.addEventListener('resize', () => { if (helpAnchor) positionHelp(); });
  window.addEventListener('scroll', event => {
    if (helpAnchor && !event.target?.closest?.('#method-help')) positionHelp();
  }, true);


  restore();state.selected={kind:'source'};render();highlightStage('source');
})();
