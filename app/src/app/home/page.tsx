import type { Metadata } from "next";
import Image from "next/image";
import { Cormorant_Garamond, Jost } from "next/font/google";
import { SiteHeader } from "./SiteHeader";
import "./home.css";

const serif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--sh-serif",
});
const sans = Jost({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600"],
  display: "swap",
  variable: "--sh-sans",
});

const TITLE = "Javier Rosa Photography | Wedding Photographer & Videographer | Fall River, Boston, Rhode Island & New England";
const DESCRIPTION =
  "Javier Rosa Photography is a professional photography and videography company based in Fall River, Massachusetts, serving Boston, Rhode Island, and all of New England. Weddings, elopements, engagements, cinematic wedding videography, real estate photography and commercial video.";
const SITE_URL = "https://javier-dashboard-preview.vercel.app";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/home" },
  openGraph: {
    title: "Javier Rosa Photography",
    description: DESCRIPTION,
    url: `${SITE_URL}/home`,
    siteName: "Javier Rosa Photography",
    type: "website",
    locale: "en_US",
    images: [{ url: `${SITE_URL}/home/hero.jpg`, width: 1920, height: 1080, alt: "Couple on their wedding day, photographed by Javier Rosa Photography" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Javier Rosa Photography",
    description: DESCRIPTION,
    images: [`${SITE_URL}/home/hero.jpg`],
  },
};

const BOOK = "/start";
const INSTAGRAM = "https://www.instagram.com/javier.rosa.photography/";

const SERVICES = [
  {
    n: "01",
    title: "Weddings",
    img: "/home/service-weddings.jpg",
    alt: "Wedding photography",
    text: "We offer comprehensive wedding day coverage, ensuring that no special moment is missed. From the pre-ceremony excitement to the final dance, we’re there to document it all.",
  },
  {
    n: "02",
    title: "Elopements",
    img: "/home/service-elopements.jpg",
    alt: "Elopement photography",
    text: "We offer flexible packages designed to meet your specific needs. Whether you’re eloping in a picturesque destination, a hidden gem, or even in your backyard, our services can be customized to suit your vision.",
  },
  {
    n: "03",
    title: "Engagements",
    img: "/home/service-engagements.jpg",
    alt: "Engagement photography",
    text: "Let us capture your love story from the beginning. Our engagement photography sessions are designed to showcase your unique connection.",
  },
];

const MORE_SERVICES = [
  {
    title: "Cinematic wedding videography",
    text: "Your day, in motion.",
    href: "https://www.javierrosaphotography.com/weddingvideography",
  },
  {
    title: "Studio sessions",
    text: "Portraits, headshots & branding, fashion & editorial, creative concepts.",
    href: "https://www.javierrosaphotography.com/studiosessions",
  },
  {
    title: "Real estate media",
    text: "Interior photography, drone aerials, video tours and twilight exteriors.",
    href: "https://www.javierrosaphotography.com/7filmspropertysolutions",
  },
  {
    title: "Commercial video",
    text: "Brand films, commercials and business content by 7 Films Productions.",
    href: "https://www.javierrosaphotography.com/7filmsproductions",
  },
];

const PORTFOLIO = [
  // Order matters: it matches the mosaic placements .sh-tile-1 … .sh-tile-9 in home.css.
  { src: "/home/blog-five-bridge.jpg", alt: "Jordan and Larissa's summer wedding at Five Bridge Inn", label: "Weddings" },
  { src: "/home/testimonial-taryn-corey.jpg", alt: "Taryn and Corey's sunset wedding portrait on the dock by Javier Rosa Photography", label: "Weddings" },
  { src: "/home/blog-barker-house.jpg", alt: "Chris and Chantelle Rosa's wedding at The Barker House", label: "Weddings" },
  { src: "/home/service-elopements.jpg", alt: "Couple sharing a quiet moment under a veil", label: "Elopements" },
  { src: "/home/blog-tips.jpg", alt: "Bride getting ready with her bridesmaids", label: "Getting ready" },
  { src: "/home/service-engagements.jpg", alt: "Couple on a boat during an engagement session", label: "Engagements" },
  { src: "/home/realestate-aerial.jpg", alt: "Aerial drone view of a coastal New England shoreline", label: "Real estate" },
  { src: "/home/service-weddings.jpg", alt: "Bride in a white gown and veil under a garden arbor", label: "Weddings" },
  { src: "/home/realestate-exterior.jpg", alt: "Coastal home exterior photographed for a listing", label: "Real estate" },
];

const STEPS = [
  {
    n: "01",
    title: "I reply",
    text: "Within 1–2 business days you’ll hear back with availability for your date and the collections that fit.",
  },
  {
    n: "02",
    title: "We talk",
    text: "A relaxed call to get to know you, your story and your vision so the photos and films feel like you.",
  },
  {
    n: "03",
    title: "Your date is reserved",
    text: "A simple agreement and retainer lock in your date. From there, I’m with you every step of the way.",
  },
];

const NAV = [
  { href: "#services", label: "Services" },
  { href: "#portfolio", label: "Portfolio" },
  { href: "#about", label: "About" },
  { href: "#booking", label: "How booking works" },
  { href: "#contact", label: "Contact" },
];

export default function HomePage() {
  const year = new Date().getFullYear();
  return (
    <div className={`sh ${serif.variable} ${sans.variable}`} id="top">
      <a className="sh-skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />

      <main id="main">
        {/* HERO */}
        <section className="sh-hero" aria-labelledby="hero-title">
          <Image
            className="sh-hero-img"
            src="/home/hero.jpg"
            alt="Bride and groom on their wedding day, photographed by Javier Rosa Photography"
            fill
            priority
            sizes="100vw"
          />
          <div className="sh-hero-in">
            <p className="sh-eyebrow">Welcome to</p>
            <h1 id="hero-title" className="sh-hero-title">
              <Image
                className="sh-hero-logo"
                src="/home/logo.png"
                alt="Javier Rosa Photography"
                width={1200}
                height={570}
                priority
                sizes="(max-width: 700px) 88vw, 600px"
              />
            </h1>
            <p className="sh-tag">Creating nostalgia that lasts for decades</p>
            <div className="sh-ctas">
              <a className="sh-btn sh-btn-gold" href={BOOK}>
                Book a Session
              </a>
              <a className="sh-btn" href="#portfolio">
                View the portfolio
              </a>
            </div>
          </div>
        </section>

        {/* AWARD STRIP */}
        <section className="sh-award" aria-label="Award">
          <div className="sh-wrap">
            <span>Voted</span>
            <b>Best Photographer &amp; Videographer of the Year 2025</b>
            <span>SouthCoast Community Choice Awards</span>
          </div>
        </section>

        {/* INTRO */}
        <section className="sh-intro">
          <div className="sh-wrap sh-intro-grid">
            <div>
              <p className="sh-eyebrow">Fall River · Boston · Rhode Island · New England</p>
              <h2 className="sh-h2">
                Honest, meaningful stories, <em>told beautifully.</em>
              </h2>
            </div>
            <div className="sh-prose">
              <p>
                <strong>Javier Rosa Photography</strong> is a professional photography and videography company based in Fall
                River, Massachusetts, serving Boston, Rhode Island, and all of New England. I also offer travel shoots and
                elopements for couples and clients who want something truly unique, wherever their story takes them.
              </p>
              <p>
                I specialize in wedding photography, cinematic wedding videography, real estate photography, commercial
                video production, and branded content. Whether it’s a wedding day, a business project, or a special event,
                my focus is always on telling your story in an honest and meaningful way.
              </p>
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section className="sh-section" id="services" aria-labelledby="services-title">
          <div className="sh-wrap">
            <div className="sh-head">
              <p className="sh-eyebrow">Services</p>
              <h2 className="sh-h2" id="services-title">
                How we can <em>work together</em>
              </h2>
            </div>
            <div className="sh-services">
              {SERVICES.map((s) => (
                <article className="sh-svc" key={s.title}>
                  <div className="sh-svc-im">
                    <Image src={s.img} alt={s.alt} fill sizes="(max-width: 800px) 100vw, 33vw" />
                    <span className="sh-svc-n" aria-hidden="true">
                      {s.n}
                    </span>
                  </div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </article>
              ))}
            </div>
            <ul className="sh-more">
              {MORE_SERVICES.map((s) => (
                <li key={s.title}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer">
                    <span className="sh-more-t">{s.title}</span>
                    <span className="sh-more-d">{s.text}</span>
                    <span className="sh-more-a" aria-hidden="true">
                      →
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* PORTFOLIO */}
        <section className="sh-section sh-portfolio" id="portfolio" aria-labelledby="portfolio-title">
          <div className="sh-wrap">
            <div className="sh-head sh-head-row">
              <div>
                <p className="sh-eyebrow">Weddings · Elopements · Engagements · Real estate</p>
                <h2 className="sh-h2" id="portfolio-title">
                  Moments <em>worth keeping</em>
                </h2>
              </div>
              <a className="sh-btn" href="https://www.javierrosaphotography.com/weddings" target="_blank" rel="noopener noreferrer">
                View the gallery
              </a>
            </div>
            <div className="sh-grid">
              {PORTFOLIO.map((p, i) => (
                <figure className={`sh-tile sh-tile-${i + 1}`} key={p.src}>
                  <Image src={p.src} alt={p.alt} fill sizes="(max-width: 700px) 50vw, (max-width: 1100px) 33vw, 25vw" />
                  <figcaption>{p.label}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        {/* ABOUT */}
        <section className="sh-section sh-about" id="about" aria-labelledby="about-title">
          <div className="sh-wrap sh-about-grid">
            <div className="sh-about-pic">
              <Image
                src="/home/about-javier.jpg"
                alt="Javier Rosa from Javier Rosa Photography"
                fill
                sizes="(max-width: 900px) 100vw, 40vw"
              />
            </div>
            <div>
              <p className="sh-eyebrow">Nice to meet you</p>
              <h2 className="sh-h2" id="about-title">
                Hey, I’m <em>Javier</em>
              </h2>
              <p className="sh-kicker">Photographer. Traveller. Discoverer.</p>
              <p className="sh-based">Based in New England</p>
              <div className="sh-prose">
                <p>
                  I specialize in wedding photography, cinematic wedding videography, real estate media, and commercial
                  video, serving Massachusetts, Rhode Island, Boston, and all of New England. I also offer travel shoots
                  and elopements.
                </p>
                <p>
                  Through Javier Rosa Photography, I focus on creating a relaxed, comfortable experience so every photo and
                  film feels natural and authentic.
                </p>
                <p>
                  Before this, I worked as a police officer, then followed my passion and built a career in visual
                  storytelling. I also founded 7 Films Productions, where I create branded videos, commercials, and business
                  content.
                </p>
                <p>My goal is simple: deliver high-quality photos and films that tell your story honestly and last a lifetime.</p>
              </div>
            </div>
          </div>
        </section>

        {/* TESTIMONIAL */}
        <section className="sh-section sh-testi" aria-labelledby="testi-title">
          <div className="sh-wrap sh-testi-grid">
            <figure className="sh-testi-pic">
              <Image
                src="/home/testimonial-taryn-corey.jpg"
                alt="Taryn and Corey's sunset wedding portrait on the dock by Javier Rosa Photography"
                fill
                sizes="(max-width: 900px) 100vw, 38vw"
              />
            </figure>
            <div>
              <p className="sh-eyebrow">Testimonials</p>
              <h2 className="sh-h2" id="testi-title">
                Kind words from <em>the best people</em>
              </h2>
              <p className="sh-stars" aria-label="Five stars">
                ★★★★★
              </p>
              <blockquote>
                “We were so lucky to have Javier shoot our wedding! Not only was he beyond professional, but he works magic
                with his camera! He sees beauty in every image, and anything can become a beautiful shot! He made working with
                him so easy and provided easy to follow instructions, and was cognizant of time, and worked smoothly with all
                parties! He was incredibly easy to communicate with, and asked for your opinion on photos ahead of time, and
                was more than happy to change or modify something if you don’t like it. Honestly the best photographer to work
                with!! We will definitely be using him again in the future for other opportunities!!”
              </blockquote>
              <p className="sh-cite">Taryn &amp; Corey</p>
            </div>
          </div>
        </section>

        {/* HOW BOOKING WORKS */}
        <section className="sh-section sh-steps" id="booking" aria-labelledby="booking-title">
          <div className="sh-wrap">
            <div className="sh-head">
              <p className="sh-eyebrow">What happens next</p>
              <h2 className="sh-h2" id="booking-title">
                Simple, personal, <em>stress-free</em>
              </h2>
            </div>
            <ol className="sh-step-list">
              {STEPS.map((s) => (
                <li key={s.n}>
                  <span className="sh-step-n" aria-hidden="true">
                    {s.n}
                  </span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="sh-center">
              <a className="sh-btn sh-btn-gold" href={BOOK}>
                Book a Session
              </a>
            </div>
          </div>
        </section>

        {/* CONTACT / CTA */}
        <section className="sh-contact" id="contact" aria-labelledby="contact-title">
          <Image className="sh-contact-bg" src="/home/realestate-aerial.jpg" alt="" fill sizes="100vw" aria-hidden="true" />
          <div className="sh-wrap sh-contact-in">
            <p className="sh-eyebrow">Now booking</p>
            <h2 className="sh-h2" id="contact-title">
              Let’s plan <em>your shoot</em>
            </h2>
            <p className="sh-contact-lead">
              Weddings, elopements, engagements, real estate and commercial video across Fall River, Boston, Rhode Island
              and New England.
            </p>
            <div className="sh-ctas">
              <a className="sh-btn sh-btn-gold" href={BOOK}>
                Book a Session
              </a>
              <a className="sh-btn" href="mailto:javier@javierrosaphotography.com">
                Email Javier
              </a>
            </div>
            <dl className="sh-contact-list">
              <div>
                <dt>Email</dt>
                <dd>
                  <a href="mailto:javier@javierrosaphotography.com">javier@javierrosaphotography.com</a>
                </dd>
              </div>
              <div>
                <dt>Phone</dt>
                <dd>
                  <a href="tel:+15089040186">(508) 904-0186</a>
                </dd>
              </div>
              <div>
                <dt>Instagram</dt>
                <dd>
                  <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer">
                    @javier.rosa.photography
                  </a>
                </dd>
              </div>
              <div>
                <dt>Based in</dt>
                <dd>Fall River, MA</dd>
              </div>
            </dl>
          </div>
        </section>
      </main>

      <footer className="sh-footer">
        <div className="sh-wrap sh-footer-grid">
          <a className="sh-footer-logo" href="#top" aria-label="Javier Rosa Photography — back to top">
            <Image src="/home/logo.png" alt="Javier Rosa Photography" width={1200} height={570} sizes="200px" />
          </a>
          <nav aria-label="Footer">
            <ul>
              {NAV.map((l) => (
                <li key={l.href}>
                  <a href={l.href}>{l.label}</a>
                </li>
              ))}
              <li>
                <a href={BOOK}>Book a Session</a>
              </li>
            </ul>
          </nav>
          <div className="sh-footer-contact">
            <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer">
              Instagram
            </a>
            <a href="mailto:javier@javierrosaphotography.com">javier@javierrosaphotography.com</a>
          </div>
        </div>
        <div className="sh-wrap sh-footer-bottom">
          <span>© {year} Javier Rosa Photography · Fall River, MA</span>
          <nav className="sh-footer-legal" aria-label="Legal">
            <a href="/privacy">Privacy Policy</a>
            <a href="/terms">Terms &amp; Conditions</a>
          </nav>
          <a href={INSTAGRAM} target="_blank" rel="noopener noreferrer">
            @javier.rosa.photography
          </a>
        </div>
      </footer>
    </div>
  );
}
