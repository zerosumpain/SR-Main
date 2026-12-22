<script lang="ts">
  // PermIcon — a small drawn icon for each permission and entitlement the manifest lists,
  // matched by what the key is about rather than by exact name, so a new key still gets a
  // sensible drawing and the unknown fall back to a plain mark.
  let { name }: { name: string } = $props();
  const k = $derived(name.toLowerCase());
  const kind = $derived(
    k.includes('health') ? 'heart'
    : k.includes('location') ? 'pin'
    : k.includes('motion') ? 'walk'
    : k.includes('camera') ? 'camera'
    : k.includes('network') ? 'wifi'
    : k.includes('speech') ? 'speech'
    : k.includes('microphone') ? 'mic'
    : k.includes('time-sensitive') ? 'clock'
    : k.includes('push') ? 'bell'
    : k.includes('apple') ? 'person'
    : k.includes('keychain') ? 'key'
    : 'dot',
  );
  const extra = $derived(k.includes('always') || k.includes('background') ? 'sweep' : k.includes('update') ? 'plus' : null);
</script>

<!-- Flat and filled, two colours: whatever the drawing stands on lends it both. -->
<svg viewBox="0 0 96 96" aria-hidden="true">
  {#if kind === 'heart'}<path class="a" d="M48 88L10 48A23 23 0 0 1 48 22A23 23 0 0 1 86 48Z" />{#if extra !== 'plus'}<path class="t" d="M14 50H34L42 34L54 64L60 50H82V60H66L54 84L42 58L40 60H22Z" />{/if}
  {:else if kind === 'pin'}<path class="a" d="M48 92L20 52A33 33 0 1 1 76 52Z" /><circle class="t" cx="48" cy="36" r="13" />
  {:else if kind === 'walk'}<circle class="a" cx="54" cy="14" r="12" /><path class="t" d="M38 30H60L66 46L82 52L78 62L58 56L56 62L66 72L62 94H50L53 76L42 66L36 76L22 92L13 84L26 68L36 42L28 46L24 60H13L18 38Z" />
  {:else if kind === 'camera'}<path class="t" d="M4 26H28L36 12H60L68 26H92V84H4Z" /><circle class="a" cx="48" cy="54" r="20" />
  {:else if kind === 'wifi'}<path class="t" d="M4 36A62 62 0 0 1 92 36L80 48A45 45 0 0 0 16 48ZM24 56A34 34 0 0 1 72 56L60 68A17 17 0 0 0 36 68Z" /><circle class="a" cx="48" cy="80" r="11" />
  {:else if kind === 'speech'}<path class="t" d="M6 12H90V68H46L24 90V68H6Z" /><path class="a" d="M22 34H30V46H22ZM38 24H46V56H38ZM54 30H62V50H54ZM70 36H78V44H70Z" />
  {:else if kind === 'mic'}<rect class="a" x="32" y="4" width="32" height="54" rx="16" /><path class="t" d="M14 40H25A23 23 0 0 0 71 40H82A34 34 0 0 1 54 73V82H70V92H26V82H42V73A34 34 0 0 1 14 40Z" />
  {:else if kind === 'bell'}<path class="t" d="M8 74L20 60V38A28 28 0 0 1 76 38V60L88 74ZM34 80H62A14 14 0 0 1 34 80Z" /><circle class="a" cx="74" cy="20" r="15" />
  {:else if kind === 'clock'}<path class="a" d="M20 4L4 20L14 30L30 14ZM76 4L92 20L82 30L66 14Z" /><path class="t" d="M48 14A38 38 0 1 1 47.9 14ZM42 30V56L64 68L69 59L53 50V30Z" fill-rule="evenodd" />
  {:else if kind === 'person'}<circle class="t" cx="42" cy="26" r="22" /><path class="t" d="M2 92A40 40 0 0 1 82 92Z" /><path class="a" d="M58 60L66 52L74 60L90 40L98 47L75 76Z" />
  {:else if kind === 'key'}<path class="a" d="M30 22A26 26 0 0 1 55 41H94V68H82V55H74V64H62V55H55A26 26 0 1 1 30 22ZM30 38A10 10 0 1 0 30.1 38Z" fill-rule="evenodd" />
  {:else}<path class="t" d="M12 12H84V84H12Z" /><circle class="a" cx="48" cy="48" r="16" />{/if}
  {#if extra === 'sweep'}<path class="t" d="M76 92A44 44 0 0 0 95 66L84 62A32 32 0 0 1 70 82Z" />{/if}
  {#if extra === 'plus'}<path class="t" d="M42 34H54V48H68V60H54V74H42V60H28V48H42Z" />{/if}
</svg>

<style>
  svg { width: 100%; height: 100%; display: block; overflow: visible; }
  .t { fill: var(--p-text); }
  .a { fill: var(--p-mark); }
</style>
