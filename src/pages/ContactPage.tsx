import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, Github, Linkedin, Mail, MapPin, Send } from 'lucide-react';
import { usePortfolio } from '../context/PortfolioContext';

export const ContactPage: React.FC = () => {
  const { profile, sendContactInquiry } = usePortfolio();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (message.trim().length < 5) {
      setErrorMsg('Please enter a message of at least 5 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await sendContactInquiry({ name, email, subject, message });
      setSubmitted(true);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to send inquiry right now.';
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-16 pt-8 sm:pt-12">
      <div className="space-y-2 border-b border-[#E3DACD] pb-6">
        <p className="text-xs font-medium text-[#8F6D36]">Get In Touch</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#2C1E16]">
          Let&apos;s <span className="font-editorial text-[#8F6D36]">collaborate.</span>
        </h1>
        <p className="text-sm text-[#726155] max-w-2xl">
          Reach out regarding software engineering internships, freelance web development projects, or technical collaborations.
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-12 items-start">
        {/* Left: Direct Channels & Availability */}
        <div className="lg:col-span-5 space-y-10">
          <div className="space-y-5">
            <h2 className="font-display text-xl font-bold text-[#2C1E16]">Direct Contact</h2>
            <ul className="divide-y divide-[#E3DACD] text-sm">
              <li className="py-3.5">
                <a
                  href={`mailto:${profile.email}`}
                  className="flex items-start gap-3 text-[#5A4A3F] hover:text-[#2C1E16] transition-colors"
                >
                  <Mail className="w-4 h-4 text-[#B89352] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#8A786B]">Email</p>
                    <p className="font-medium break-all text-[#2C1E16]">{profile.email}</p>
                  </div>
                </a>
              </li>
              <li className="py-3.5">
                <a
                  href={profile.githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3 text-[#5A4A3F] hover:text-[#2C1E16] transition-colors"
                >
                  <Github className="w-4 h-4 text-[#B89352] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#8A786B]">GitHub</p>
                    <p className="font-medium break-all inline-flex items-center gap-1 text-[#2C1E16]">
                      {profile.githubUrl.replace('https://', '')}
                      <ExternalLink className="w-3 h-3 text-[#8A786B]" />
                    </p>
                  </div>
                </a>
              </li>
              <li className="py-3.5">
                <a
                  href={profile.linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-3 text-[#5A4A3F] hover:text-[#2C1E16] transition-colors"
                >
                  <Linkedin className="w-4 h-4 text-[#B89352] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-[#8A786B]">LinkedIn</p>
                    <p className="font-medium break-all inline-flex items-center gap-1 text-[#2C1E16]">
                      {profile.linkedinUrl.replace('https://www.', '')}
                      <ExternalLink className="w-3 h-3 text-[#8A786B]" />
                    </p>
                  </div>
                </a>
              </li>
              <li className="py-3.5 flex items-start gap-3 text-[#5A4A3F]">
                <MapPin className="w-4 h-4 text-[#B89352] mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs text-[#8A786B]">Location</p>
                  <p className="font-medium text-[#2C1E16]">{profile.location}</p>
                </div>
              </li>
            </ul>
          </div>

          <div className="space-y-4 rounded-2xl border border-[#E3DACD] bg-[#F3EDE2]/75 p-6">
            <h2 className="font-display text-xl font-bold text-[#2C1E16]">Availability</h2>
            <p className="text-xs text-[#726155] leading-relaxed">{profile.availability}</p>
            <ul className="divide-y divide-[#E3DACD] text-sm text-[#4B382C]">
              <li className="py-3">Software Developer Internships</li>
              <li className="py-3">Freelance Web &amp; Full-Stack Builds</li>
              <li className="py-3">Open-Source &amp; Hackathon Collaborations</li>
            </ul>
          </div>
        </div>

        {/* Right: Contact Form */}
        <div className="lg:col-span-7 rounded-2xl border border-[#E3DACD] bg-[#FFFDF9] p-6 sm:p-8 space-y-6 shadow-[0_8px_30px_rgba(44,30,22,0.03)]">
          <div className="space-y-1.5">
            <h2 className="font-display text-xl font-bold text-[#2C1E16]">Send a Message</h2>
            <p className="text-xs text-[#726155] leading-relaxed">
              Messages submitted here are saved directly to Arjun&apos;s Firestore portfolio inbox. Automated email/SMTP forwarding is not configured yet—for urgent requests, email{' '}
              <a
                href={`mailto:${profile.email}`}
                className="text-[#2C1E16] font-medium underline underline-offset-2"
              >
                {profile.email}
              </a>{' '}
              directly.
            </p>
          </div>

          {submitted && (
            <div className="flex items-start gap-3 rounded-xl border border-[#C5A265] bg-[#F3EDE2] p-4 text-sm text-[#2C1E16]">
              <CheckCircle2 className="w-5 h-5 text-[#8F6D36] shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">Message saved to portfolio inbox.</p>
                <p className="text-xs text-[#5A4A3F] mt-0.5">
                  Thank you for reaching out. Your inquiry is stored securely for Arjun Selvam to review.
                </p>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 p-3.5 text-xs text-rose-900">
              {errorMsg}
            </div>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="contact-name" className="text-xs font-medium text-[#5A4A3F]">
                  Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A49488] focus:outline-none focus:border-[#2C1E16]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="contact-email" className="text-xs font-medium text-[#5A4A3F]">
                  Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A49488] focus:outline-none focus:border-[#2C1E16]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-subject" className="text-xs font-medium text-[#5A4A3F]">
                Subject
              </label>
              <input
                id="contact-subject"
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Internship / Freelance Project / Collaboration"
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A49488] focus:outline-none focus:border-[#2C1E16]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contact-message" className="text-xs font-medium text-[#5A4A3F]">
                Message
              </label>
              <textarea
                id="contact-message"
                rows={5}
                required
                minLength={5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share details about the opportunity or project..."
                className="w-full rounded-xl border border-[#D6CABB] bg-[#FBF8F3] px-3.5 py-2.5 text-sm text-[#2C1E16] placeholder:text-[#A49488] focus:outline-none focus:border-[#2C1E16]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium rounded-full bg-[#2C1E16] text-[#FBF8F3] hover:bg-[#3E2B20] transition-colors disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Saving Inquiry...' : 'Send Message'}
              </button>

              <a
                href={`mailto:${profile.email}?subject=${encodeURIComponent(subject || 'Portfolio Inquiry')}`}
                className="text-xs font-medium text-[#726155] hover:text-[#2C1E16] underline underline-offset-4 transition-colors"
              >
                Or open default email app
              </a>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
