/* Hexagrammic Magic: 8-hexagram progression chains for The Chronicles of Auld Ewe.
   Recalculated 2027-01-01 from the King Wen line table. The printed chains did not follow their own line changes.
   Rule (from the Magic Progression System): change the stated number of lines at each step, lowest lines first, never the same
   lines twice running, and never return to a hexagram already in the chain. One recipe per level then works for all 64 hexagrams.
     Level 1 changes 2 lines, then 1, alternating (as the document's worked example does)
     Level 2 changes 4 lines, then 2 each time
     Level 3 changes all 6 lines, then 3, then 2 each time
   Level 1 needs line 3 once: with lines 1 and 2 alone only 4 hexagrams can ever be reached, and a chain needs 8. */
(function (root) {
    'use strict';
    var RECIPES = {
        1: [[1, 2], [1], [1, 2], [3], [1, 2], [1], [1, 2]],
        2: [[1, 2, 3, 4], [1, 2], [1, 3], [1, 2], [1, 4], [1, 3], [1, 2]],
        3: [[1, 2, 3, 4, 5, 6], [1, 2, 3], [1, 2], [1, 3], [1, 2], [1, 4], [1, 2]]
    };
    // lines: { '1': '111111', ... } bottom line first (HexDieData.lookup). Returns the 8 hexagram numbers.
    function chain(n, level, lines) {
        var rev = {}, k; for (k in lines) rev[lines[k]] = +k;
        if (!lines[n] || !RECIPES[level]) throw new Error('chain: hexagram 1-64 and level 1-3 required');
        var out = [+n], bits = lines[n].split('');
        RECIPES[level].forEach(function (step) {
            step.forEach(function (l) { bits[l - 1] = bits[l - 1] === '1' ? '0' : '1'; });
            out.push(rev[bits.join('')]);
        });
        return out;
    }
    var api = { RECIPES: RECIPES, chain: chain };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AuldEweChains = api;
})(typeof window !== 'undefined' ? window : this);
