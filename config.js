// Zorqade Configuration (100% Free Backend Option)
//
// Leave these empty to run Zorqade in LOCAL mode (browser localStorage + IndexedDB).
// To make accounts, developer studios, and published games LIVE across all users
// and devices for free, create a free Supabase project (https://supabase.com),
// run `supabase-schema.sql` in its SQL Editor, and paste your Project URL and
// Publishable / Anon Key below:

window.ZORQADE_CONFIG = {
  SUPABASE_URL: "https://zrkricnoowmaiumyoqhs.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_Y8AWYE1TNKER-sATIw4JLg_RB_-Ja8S",

  // Ads Settings (Portal-level + In-Game SDK)
  ADS: {
    // Enable portal-level banner ad slots on Discover and inside the Game Player
    ENABLED: true,
    // Show subtle "Ad Space" placeholders while no live ad network code is configured
    SHOW_PLACEHOLDERS: true,
    // Seconds for simulated Interstitial / Rewarded ad overlay (until real ad tag is connected)
    DEMO_AD_SECONDS: 5,
    // Optional Google AdSense client ID (e.g. "ca-pub-XXXXXXXXXXXXXXXX") when approved
    ADSENSE_CLIENT: "",
    // Optional AdSense slot IDs
    BANNER_SLOT_ID: "",
    PLAYER_SLOT_ID: "",
  },
};
