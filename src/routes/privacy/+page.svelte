<script lang="ts">
  import LegalPage from '$lib/components/LegalPage.svelte';
  import LegalSection from '$lib/components/LegalSection.svelte';
</script>

<svelte:head>
  <title>Privacy — Strange Ramblings</title>
  <meta name="description" content="What strangeramblings.com collects, why, and what it does with it." />
</svelte:head>

<LegalPage title="Privacy" path="/privacy" updated="27 December 2026">
  <LegalSection>
    <p>
      Strange Ramblings is my personal website, run by me, John Kelly, in the UK. It isn't a business and
      it doesn't sell anything, least of all you. This page says what the site collects, why, and what I do
      with it, and I've tried to keep it to what the site actually does rather than what a template says it
      might.
    </p>
  </LegalSection>

  <LegalSection letter="A" kicker="Reading" title="If you're just reading" tint>
    <p>
      You don't need an account to read anything public here. I count visits with Umami, which I host
      myself at analytics.strangeramblings.com — it doesn't set cookies and doesn't know who you are. It
      tells me which pages get read, how fast they load, which links out get followed and which files
      get downloaded, and roughly where visits come from (country and city, worked out from your IP
      address, which isn't stored). Share and sign-in links are stripped of their keys before they're
      counted. Blog posts also note how far down a page a read got, keyed on an id that lives in your
      browser tab and dies with it, with no IP address and no identity attached. The totals, and which
      public pages are read most, are shown to everyone on the <a href="/">front page</a>.
    </p>
    <p>
      On public pages such as the home page, the blog and projects, Umami may also record how a
      visit moves through the page (scrolling, clicks, what was on screen), so I can see where a page
      confuses people. Anything typed into a form is masked before it's recorded, and nothing is recorded
      once you're signed in.
    </p>
    <p>
      If I've sent you a link to one of my projects, the same goes for that project's pages: Umami
      records how the visit moves through them, with anything you type masked, and notes which of my
      links you came in on (by the name I gave the link, never the link's key). That's how I learn
      whether what I shared was useful. The key is taken out of the address bar as soon as the page
      opens, so it isn't recorded anywhere.
    </p>
    <p>
      If you're signed in, your visits are labelled with your role (owner, member or guest) and an id
      scrambled from your account so it can't be turned back into it — enough to tell my own and my
      family's use apart from everyone else's. Your email address is never sent.
    </p>
    <p>
      If you turn on the projects page's scroll effects, your browser keeps one word to remember it; that is
      never sent to me.
    </p>
    <p>
      Pages reach you through Cloudflare, and the site runs on a server rented from Hetzner in the EU, so
      both see the ordinary technical details any website request carries, like your IP address, for as
      long as their own logs keep them.
    </p>
  </LegalSection>

  <LegalSection letter="B" kicker="Comments" title="If you leave a comment">
    <p>
      A comment stores the name you type and what you wrote, both public, plus a one-way hash of your IP
      address that I use only to slow down spam — I can't turn it back into the address.
    </p>
  </LegalSection>

  <LegalSection letter="C" kicker="Signing in" title="If you sign in with Google" tint>
    <p>
      Signing in is by invitation only. When you choose "Sign in with Google", Google tells the site your
      name, email address and profile picture, and the site checks the email against the people I've
      invited. If you aren't on that list you're turned away and nothing is kept, apart from a line in the
      server log saying the address tried and was refused. If you are, the site sets a session cookie so
      you stay signed in. Apart from the projects page choice above, that's the only cookie it uses.
    </p>
  </LegalSection>

  <LegalSection letter="D" kicker="Gmail" title="If you connect a Gmail account">
    <p>
      Only I and people I've invited can connect a mailbox, and only from a signed-in session. My own
      mailbox is connected with permission to read, label and send mail, because my automations do those
      things on my behalf. An invited family member's mailbox is connected read-only, it can only be their
      own address, and what's read from it lands in their own private space on the site that nobody else
      can see.
    </p>
    <p>
      A connected mailbox is read at least once a night (I can also run it by hand), and most of it is left
      alone. To know who you write to, the site reads the To and Cc lines of your sent mail from the past
      year and keeps only a one-way hash of each address. A thread is only taken in if you've starred it or
      given it the label "intel", or if it's correspondence with a person (a thread you wrote in, someone
      you write to, or anyone else who isn't a newsletter or an automated sender) and an automatic check
      agrees it's worth remembering rather than a receipt or a pleasantry. That check sends the thread's
      subject, who was on it and its first 1,500 or so characters to an AI model, whichever way it decides.
      Threads
      that are taken in become notes and facts in your own private knowledge graph, and to do that their
      full text is sent to the AI model providers the site uses (currently OpenAI, OpenRouter and
      OpenCode; the last two pass it to the company whose model is answering) under their API terms. Every other recent thread is kept only as its subject, who was on it and the
      date, and that is deleted after 14 days. I don't use any of it to
      train models, I don't sell it, and I don't use it for advertising. The access tokens Google issues
      are stored encrypted.
    </p>
    <p>
      The site's use and transfer of information received from Google APIs adheres to the
      <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener">Google API Services User Data Policy</a>,
      including the Limited Use requirements.
    </p>
    <p>
      You can take the access away whenever you like, from the site or from your
      <a href="https://myaccount.google.com/permissions" target="_blank" rel="noopener">Google account's third-party access page</a>.
      When I disconnect a mailbox on the site, what was taken from it is deleted: the notes made from its
      mail, the graph facts drawn from them, its search index and any attachments that were saved. If you
      take the access away from Google's side instead, or you'd just like it gone, ask me and I'll delete
      what was read from your mailbox.
    </p>
  </LegalSection>

  <LegalSection letter="E" kicker="The iPhone app" title="If you use the iPhone app" tint>
    <p>
      The app uploads the Apple Health categories you choose to John's server, including workout routes
      when allowed. Background location is a separate choice. Location sharing lets permitted family
      members see your current status and map; your own history and a parent's named wards have more
      detailed views. Family membership is checked by the site, and removing access invalidates paired devices.
      Daily steps appear on the family board only after a separate opt-in, off by default. Location
      consent alone does not share your steps. Family boards can appear in widgets and notifications.
    </p>
    <p>
      The configured owner's Health export is copied into SR-Health and selected owner figures can appear
      on the public Health dashboard. Other people's private Health uploads are not published there.
      These records are not end-to-end encrypted: the server operator can access stored data. Maps in the
      app come from Apple and OpenFreeMap, and maps on the site from Mapbox. A trip's weather comes from
      Open-Meteo and its exchange rates from Frankfurter. Each of them receives the request and ordinary
      network details. Apple carries notification and
      Live Activity payloads. Notification details and journey Live Activities are off by default for each paired phone. Enabling them can reveal names, places, journey status and step counts on its Lock Screen; you can change the choices in the app’s Settings.
    </p>
    <p>
      The app asks before it sends anything to jkai, the site's AI assistant. If you say yes, what you
      write or say to it, the photos and files you attach, and whatever it looks up to answer you go to
      the AI companies described above. That can include your health figures, places, calendar and the
      family's messages. If you ask it for audio, the words may go to ElevenLabs. You can change your
      mind in the app's Settings, under AI and your data. Everything else in the app works without it.
    </p>
    <p>
      Messages you write in the family chat are stored on the site and sent to everyone in the family.
      jkai reads them when I ask it about them, and they go into my daily brief, so they can reach the
      AI companies described above. You can delete your own. Touch and hold anybody else's to report it,
      which hides it and writes me an email to send, or to block that person for up to a week.
    </p>
    <p>
      Photo sync is off until you turn it on. It copies the photos and videos on your phone to your Drive
      on the site, and never removes any from the phone. The microphone, camera, Bluetooth and local
      network are used only for the features that ask for them: voice notes and recordings, photos and
      codes, finding an e-bike, and playing with people nearby.
    </p>
    <p>
      Companion locations, journeys and daily step counts are kept until deleted (they build the household's longer-term patterns), queued household alerts for seven days, and cached
      household views for at most five minutes. Health records stay until deleted. Pausing location
      sharing stops uploads and invalidates shared views; it does not erase history. Switching family
      steps off hides your counts and removes the board's copies on the next successful refresh.
      Deleting uploaded data removes the raw companion copy and queues removal of Main's derived
      movement/events/journeys/steps and the Health export. Services acknowledge each copy separately;
      a failed service is retried and pairing stays blocked until completion. Apple Health on the phone,
      named places, other-source location history and account membership remain. Backups expire separately.
      Disconnecting the website revokes that website credential, with an offline retry; companion upload
      and location controls are separate. Disconnect the companion to stop its collection and upload.
    </p>
  </LegalSection>

  <LegalSection letter="F" kicker="Retention" title="Keeping and deleting">
    <p>
      I keep things for as long as the feature they belong to needs them. The site is backed up, encrypted,
      so something deleted can live on in a backup for a while before the backups roll over. If you want
      something you gave the site removed, ask me and I'll do it.
    </p>
  </LegalSection>

  <LegalSection letter="G" kicker="Your rights" title="Your rights" tint>
    <p>
      Under UK data protection law you can ask what I hold about you, have it corrected or deleted, or
      object to how it's used. You can also complain to the
      <a href="https://ico.org.uk/make-a-complaint/" target="_blank" rel="noopener">Information Commissioner's Office</a>,
      though I'd rather you told me first.
    </p>
  </LegalSection>

  <LegalSection letter="H" kicker="Contact" title="Getting hold of me">
    <p>
      Email me at <a href="mailto:john@strangeramblings.com">john@strangeramblings.com</a>. If this page
      changes, the date at the top changes with it.
    </p>
  </LegalSection>
</LegalPage>
