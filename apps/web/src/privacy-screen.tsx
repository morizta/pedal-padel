/** /privacy: kebijakan privasi. Isinya janji ke pengguna: ubah bersama perilaku aplikasinya. */
import type { ReactNode } from "react";

/** Alamat yang boleh dilihat umum. Wajib diisi sebelum rilis (docs/rilis.md). */
const CONTACT = "";

export function PrivacyLink({ newTab, className = "" }: { newTab?: boolean; className?: string }) {
  return (
    <a
      href="/privacy"
      {...(newTab && { target: "_blank", rel: "noreferrer" })}
      className={`font-semibold text-primary underline-offset-2 hover:underline ${className}`}
    >
      Privacy policy
    </a>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

const list = "list-disc space-y-1.5 pl-5";

export function PrivacyScreen() {
  return (
    <article className="mx-auto max-w-xl space-y-7 break-words leading-relaxed">
      <header>
        <h1 className="text-balance font-display text-[1.75rem] font-extrabold leading-tight tracking-tight">
          Privacy policy
        </h1>
        <p className="mt-1 text-sm text-on-surface-variant">
          For SICOPA at sicopa.cloud. Last updated 30 December 2026.
        </p>
      </header>

      <Part title="What we keep">
        <ul className={list}>
          <li>Your account: email, name and username. If you sign up with a password, only a scrambled version of it is kept.</li>
          <li>What you add to your profile: a photo, and your gender for mixed sessions.</li>
          <li>What you do in SICOPA: clubs, sessions, partners, scores, and the places, notes and photos you enter.</li>
          <li>Guests: the name, and gender if given, that someone enters for a player without an account.</li>
          <li>If you turn on phone notifications: the address your browser gives us to reach that phone.</li>
          <li>Technical records, such as your IP address, that servers make when you open the site.</li>
        </ul>
      </Part>

      <Part title="If you use Google to sign in">
        <p>
          Google sends us your name, email address and profile picture. We use the email to sign you in and the name to
          set up your account. We don't show the Google picture, and we can't see your Gmail, contacts, files or anything
          else in your Google account.
        </p>
      </Part>

      <Part title="Who can see it">
        <p>
          SICOPA is made for sharing results. Your name, username, photo, gender, clubs, sessions, scores and ranking can
          be seen by anyone, also without an account.
        </p>
        <p>
          A private club limits who can join. It doesn't hide the club, its sessions or its results.
        </p>
        <p>Your email, password and notifications are never shown to other players.</p>
      </Part>

      <Part title="What we use it for">
        <p>
          To run SICOPA: signing you in, making schedules, counting scores and ranking, and sending the notifications you
          turned on. We don't sell your data, show ads or use tracking tools.
        </p>
      </Part>

      <Part title="Services that help us">
        <ul className={list}>
          <li>Supabase stores the data and handles signing in.</li>
          <li>Google handles Google sign-in and supplies the fonts on our pages.</li>
          <li>Your browser's notification service, for example from Apple or Google, delivers phone notifications.</li>
        </ul>
        <p>Your browser also keeps you signed in and remembers a few choices on your device.</p>
      </Part>

      <Part title="Change or delete your data">
        <p>You can change your name, username, photo and gender in Profile, and turn off phone notifications there.</p>
        <p>
          To delete your account, or a guest name that is yours, write to us. Before we delete an account, know that:
        </p>
        <ul className={list}>
          <li>Clubs, sessions and guests you created are deleted too, for everyone in them.</li>
          <li>Sessions other people created keep your name and scores. Tell us if you want your name taken out of those.</li>
        </ul>
        <p>We keep your data until you ask us to delete it. Notifications older than 60 days are cleared over time.</p>
      </Part>

      <Part title="Contact">
        {CONTACT ? (
          <p>
            Questions or requests:{" "}
            <a href={`mailto:${CONTACT}`} className="font-semibold text-primary underline-offset-2 hover:underline">
              {CONTACT}
            </a>
          </p>
        ) : (
          <p className="font-semibold text-error">The contact email still has to be added.</p>
        )}
        <p>If this policy changes, the new version and its date appear on this page.</p>
      </Part>
    </article>
  );
}
