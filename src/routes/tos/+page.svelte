<script lang="ts">
  import LegalPage from '$lib/components/LegalPage.svelte';
  import LegalSection from '$lib/components/LegalSection.svelte';
</script>

<svelte:head>
  <title>Terms of service — Strange Ramblings</title>
  <meta name="description" content="The terms for using strangeramblings.com." />
</svelte:head>

<LegalPage title="Terms of service" path="/tos" updated="25 September 2026">
  <LegalSection>
    <p>
      Strange Ramblings is my personal website, run by me, John Kelly, in the UK. By using it you agree to
      these terms, which are short because the site is a hobby and not a product.
    </p>
  </LegalSection>

  <LegalSection letter="A" kicker="The site" title="What it is" tint>
    <p>
      A blog, some projects and a set of tools I've built for myself and a few people I've invited. Anyone
      can read the public parts. Everything behind a sign-in is by invitation, and I can give or take that
      access away at any time.
    </p>
  </LegalSection>

  <LegalSection letter="B" kicker="Warranty" title="No promises">
    <p>
      The site is provided as it is, with no guarantee that it's available, accurate or fit for any
      particular purpose. It changes often, sometimes several times a day, and things occasionally break
      while I'm working on them. Some of what you'll read or get back from the tools is written by AI
      models, which can be confidently wrong — check anything that matters before you rely on it.
    </p>
  </LegalSection>

  <LegalSection letter="C" kicker="Fair use" title="Using it fairly" tint>
    <p>
      Don't try to break in, overload it, scrape it in bulk, or use it to do anything unlawful. If you
      leave a comment, keep it civil and your own words — I'll remove anything that isn't, and I don't need
      a reason to.
    </p>
  </LegalSection>

  <LegalSection letter="D" kicker="Ownership" title="Your stuff and mine">
    <p>
      What I've written and built here is mine unless it says otherwise, and code I've published on GitHub
      carries its own licence. Anything you give the site, like a comment or a connected account, stays
      yours — you let me store and show it for the purpose you gave it, and how I handle it is set out in
      the <a href="/privacy">privacy statement</a>.
    </p>
  </LegalSection>

  <LegalSection letter="E" kicker="Connected accounts" title="Connected accounts" tint>
    <p>
      If you connect a Google account you're allowing the site the access Google showed you when you
      agreed, for the features it was connected for, and you can withdraw that at any time from the site or
      from your Google account.
    </p>
  </LegalSection>

  <LegalSection letter="F" kicker="Liability" title="Liability">
    <p>
      As far as the law allows, I'm not liable for any loss that comes from using the site or from not
      being able to. Nothing here limits anything the law says can't be limited.
    </p>
  </LegalSection>

  <LegalSection letter="G" kicker="Changes and law" title="Changes and law" tint>
    <p>
      I may update these terms, and the date at the top will say when. They're governed by the law of
      England and Wales. Questions go to me at
      <a href="mailto:john@strangeramblings.com">john@strangeramblings.com</a>.
    </p>
  </LegalSection>
</LegalPage>
