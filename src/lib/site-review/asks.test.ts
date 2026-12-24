import { describe, expect, it } from 'vitest';
import { cleanAsk, namedRepository, placeAsk, placeText, stripSecrets } from './asks';

describe('secrets never leave an opener', () => {
  // Invented values in the shapes people type. The first is the shape that was found.
  it.each([
    ['the server is at box.example and the password is Tr0ub4dor!x please deploy', 'Tr0ub4dor'],
    ['log in with password hunter2 and check', 'hunter2'],
    ['Password for the box below.\nhunter2\nThen restart it', 'hunter2'],
    ['use pw: hunter2', 'hunter2'],
    ['hunter2 is the passcode', 'hunter2'],
    ['the token is abc123def', 'abc123def'],
    ['api key: zz-9981-aa', 'zz-9981-aa'],
    ['clone https://john:s3cretpw@git.example/x', 's3cretpw'],
    ['try aB3$kk9!qq on it', 'aB3$kk9'],
  ])('%s', (text, secret) => {
    expect(stripSecrets(text)).not.toContain(secret);
    expect(cleanAsk(text) ?? '').not.toContain(secret);
  });

  it('takes the secret out before cutting to length, so the cut cannot hide the word that names it', () => {
    expect(cleanAsk(`${'please review the front page. '.repeat(40)}the password is hunter2`)).not.toContain('hunter2');
  });

  it('leaves an ordinary request alone, tokens and keys included', () => {
    const t = 'Review the spend page and cut the tokens it uses. The keyboard shortcuts are key to it.';
    expect(cleanAsk(t)).toBe(t);
  });

  it('drops pasted blocks and command tags, and says nothing when only they are left', () => {
    expect(cleanAsk('<command-name>/clear</command-name>')).toBeNull();
    expect(cleanAsk('Fix this error on the drive page <pasted_content id="1">SECRET LOG</pasted_content>')).toBe('Fix this error on the drive page');
  });
});

const place = (id: string, title: string, repo = 'SR-Main') => ({ id, title, repo, paths: id.startsWith('/') ? [id] : [] });
const places = [place('/', 'Front page'), place('/drive', 'Drive', 'SR-Drive'), place('/wildmind', 'Wildmind', 'wildmind'), place('/jkai/daydreams', 'Daydreams'), place('/projects/spend', 'Spend', 'SR-Spend'), place('/now', 'Now')];

describe('where an ask belongs', () => {
  it('is settled by a repository with one surface', () => {
    expect(placeAsk({ repo: 'wildmind', text: 'let me resize the drive cells', changed: [] }, places)?.id).toBe('/wildmind');
  });
  it('then by the name he used, then by the pages the session changed', () => {
    expect(placeAsk({ repo: 'SR-Main', text: 'a review of the daydream functionality', changed: [] }, places)?.id).toBe('/jkai/daydreams');
    expect(placeAsk({ repo: 'SR-Main', text: 'make this better', changed: [null, places[4], places[4], places[0]] }, places)?.id).toBe('/projects/spend');
    expect(placeAsk({ repo: 'SR-Main', text: 'make this better', changed: [] }, places)).toBeNull();
  });
  it('does not take an ordinary word for a page', () => {
    expect(placeText('do it now, I want it on the landing page', places)?.id).toBe('/');
    expect(placeText('do it now', places)).toBeNull();
    const work = { ...places[0], id: '/releases/work', title: 'On the way', paths: ['/releases/work'] };
    expect(placeText('the button does not work when I am offline', [work])).toBeNull();
    expect(placeText('put it on the site queue', [work])).toBe(work);
  });
});

describe('a repository he names', () => {
  const names = ['SR-Main', 'SR-Infra', 'marble-run', 'strange_rambling', 'steps', 'python'];
  it('is where the work goes, however he types it, the first if there are two', () => {
    expect(namedRepository('In sr-infra, retry a failed pull. SR-Main can wait', names)).toBe('SR-Infra');
    expect(namedRepository('marble-run: a mute button', names)).toBe('marble-run');
  });
  it('is not found in an ordinary word, a longer name or an address', () => {
    expect(namedRepository('count my steps in python', names)).toBeNull();
    expect(namedRepository('open /projects/marble-run and the marble-runner', names)).toBeNull();
  });
});
