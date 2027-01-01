import { useState } from 'react';
import { Check, Copy, Download, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { t } from '../i18n';
import type { Language } from '../types';
import { copyToClipboard } from '../utils/room';

interface DeployGuideScreenProps {
  lang: Language;
}

const WORKFLOW_SNIPPET = `name: Build & Release Android APK
on:
  push:
    branches: ["main"]
  workflow_dispatch:
permissions:
  contents: write
jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - run: npm install --no-audit --no-fund --legacy-peer-deps
      - run: npm install --no-save --no-audit --no-fund --legacy-peer-deps @capacitor/core@^6 @capacitor/cli@^6 @capacitor/android@^6
      - run: npm run build
      - run: npx cap add android && npx cap sync android && node scripts/configure-android.mjs
      - run: cd android && ./gradlew assembleRelease --no-daemon`;

export function DeployGuideScreen({ lang }: DeployGuideScreenProps) {
  const copy = t(lang);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(WORKFLOW_SNIPPET);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-16">
      <div className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-slate-50 sm:text-3xl">{copy.guide.title}</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">{copy.guide.subtitle}</p>
      </div>

      <div className="space-y-4">
        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <Download className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '১. GitHub-এ পুশ করুন (APK + Pages দুটোই)' : '01. Push to GitHub (APK + Pages together)'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'এখন .github/workflows/build-apk.yml (Release APK) এবং .github/workflows/deploy-pages.yml (GitHub Pages) দুটি আলাদা ফাইল হিসেবে রাখা আছে। GitHub Pages চালু করতে Settings → Pages → Source থেকে GitHub Actions সিলেক্ট করুন।'
                  : 'Both .github/workflows/build-apk.yml (signed Release APK) and .github/workflows/deploy-pages.yml (GitHub Pages web app) run independently on push to main. To enable the web URL, pick GitHub Actions under Settings → Pages → Source.'}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '২. Releases ট্যাব থেকে APK ডাউনলোড করুন' : '02. Download the signed APK from GitHub Releases'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'প্রায় ৩–৫ মিনিট পর GitHub রিপোজিটরির Releases ট্যাবে গিয়ে CamLink-CCTV-latest.apk ডাউনলোড করুন। সাইনিং কী-স্টোর স্বয়ংক্রিয়ভাবে তৈরি হয়, তাই সরাসরি ফোনে ইনস্টল করা যাবে।'
                  : 'Wait about 3–5 minutes for the Actions run to finish, then open your repository’s Releases tab and download CamLink-CCTV-latest.apk. The APK is signed automatically so Android installs it directly.'}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '৩. দুই ফোনে ইনস্টল করে CCTV হিসেবে চালান' : '03. Install on two phones on the same WiFi'}
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-400">
                <li>
                  {lang === 'bn'
                    ? 'দুইটি ফোনেই APK ইনস্টল করুন এবং ক্যামেরা ও মাইক্রোফোন পারমিশন Allow করুন।'
                    : 'Install the APK on both phones and tap Allow when prompted for Camera and Microphone permissions.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'প্রথম ফোনে Camera ট্যাবে গিয়ে Start Camera Broadcast চাপুন।'
                    : 'On Phone 1, open the Camera tab and tap Start Camera Broadcast.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'দ্বিতীয় ফোনে Viewer ট্যাবে গিয়ে QR কোড স্ক্যান করুন অথবা ৬ অক্ষরের কোডটি লিখুন।'
                    : 'On Phone 2, open the Viewer tab and scan the QR code or enter the 6-character code.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'APK-তে স্ক্রিন অটো-অফ হবে না (Wake Lock অন থাকে) এবং ব্যাটারি বাঁচাতে Dim Screen ব্যবহার করতে পারবেন।'
                    : 'The Android app keeps the screen awake automatically; tap Dim Screen to save battery while streaming.'}
                </li>
              </ul>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? 'WiFi-তে ইন্টারনেট না থাকলেও চলবে' : 'Works even on WiFi without internet'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'ইন্টারনেট থাকলে QR কোড দিয়ে মুহূর্তেই কানেক্ট হবে, আর ইন্টারনেট না থাকলে Offline WiFi Pairing ব্যবহার করে সরাসরি Offer/Answer কোড দিয়েও একই WiFi-তে লাইভ ভিডিও দেখা যাবে।'
                  : 'Pair in seconds with a QR code when internet is available, or use Offline WiFi Pairing to exchange Offer/Answer codes directly with zero servers when your router has no internet.'}
              </p>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]">
          <div className="flex items-center justify-between border-b border-[#1e2533] px-5 py-3 text-xs">
            <span className="font-mono text-slate-300">.github/workflows/build-apk.yml</span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0b0e14] px-3 py-1.5 font-medium text-slate-200 transition-colors hover:bg-[#19202d]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy YAML'}</span>
            </button>
          </div>
          <pre className="overflow-x-auto bg-[#0b0e14] p-5 font-mono text-xs leading-relaxed text-slate-300">
            <code>{WORKFLOW_SNIPPET}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
