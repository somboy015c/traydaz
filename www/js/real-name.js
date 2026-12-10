/* Same check as the server's RealName rule: returns null for a real-looking name, otherwise the message. */
function tdzNameProblem(raw) {
  var name = String(raw || '').trim().replace(/\s+/g, ' ');
  var BAD = 'That does not look like a real name. Please enter your real first and last name.';
  if (name.length < 5 || name.length > 60) return 'Please enter your real first and last name.';
  if (!/^\p{L}[\p{L}\p{M}'\-. ]*$/u.test(name)) return "Your name can only contain letters, spaces, hyphens (-) and apostrophes (').";
  var parts = name.split(/[ \-]+/).filter(Boolean);
  if (parts.filter(function (p) { return p.replace(/^[.']+|[.']+$/g, '').length >= 2; }).length < 2) return 'Please enter both your first name and last name.';
  var rows = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'abcdefghijklmnopqrstuvwxyz'];
  var placeholders = ['test', 'tester', 'testing', 'user', 'admin', 'fake', 'none', 'name', 'nil', 'null', 'unknown', 'customer', 'anonymous', 'nobody', 'xxx', 'abc', 'abcd', 'qwerty', 'asdf', 'demo', 'sample'];
  for (var i = 0; i < parts.length; i++) {
    var w = parts[i].replace(/^[.']+|[.']+$/g, '').toLowerCase();
    if (w.length < 2) continue;
    if (w.length > 2 && !/[aeiouyàáâãäåèéêëìíîïòóôõöùúûüýỳọẹ]/u.test(w)) return BAD;
    if (/[bcdfghjklmnpqrstvwxz]{5,}/.test(w) || /(\p{L})\1\1/u.test(w)) return BAD;
    if (placeholders.indexOf(w) !== -1) return 'Please enter your real name, not "' + parts[i] + '".';
    for (var r = 0; r < rows.length; r++) for (var k = 0; k + 4 <= rows[r].length; k++) {
      var run = rows[r].substr(k, 4);
      if (w.indexOf(run) !== -1 || w.indexOf(run.split('').reverse().join('')) !== -1) return BAD;
    }
  }
  return null;
}
window.tdzNameProblem = tdzNameProblem;
