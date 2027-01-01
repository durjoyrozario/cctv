import { useState } from 'react';
import { Check, Copy, Globe, ShieldCheck, Smartphone, Wifi } from 'lucide-react';
import { t } from '../i18n';
import type { Language } from '../types';
import { copyToClipboard } from '../utils/room';

interface DeployGuideScreenProps {
  lang: Language;
}

const WORKFLOW_SNIPPET = `name: Deploy CamLink to GitHub Pages
on:
  push:
    branches: ["main"]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: |
          if [ -f package-lock.json ]; then
            npm ci
          else
            npm install --no-audit --no-fund --legacy-peer-deps
          fi
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with:
          path: ./dist
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4`;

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
            <Globe className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '১. GitHub-এ পুশ করুন' : '01. Push this project to GitHub'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'চ্যাটের GitHub বাটনে ক্লিক করে নতুন বা বিদ্যমান রিপোজিটরিতে প্রোজেক্টটি সিঙ্ক করুন। এই প্রোজেক্টে আগে থেকেই base: "./" এবং .github/workflows/deploy.yml ফাইলটি প্রস্তুত করা আছে।'
                  : 'Sync this project to a new or existing GitHub repository. Both Vite relative assets (base: "./") and the GitHub Actions workflow (.github/workflows/deploy.yml) are already included.'}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '২. GitHub Pages চালু করুন' : '02. Enable GitHub Pages in repository settings'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'GitHub রিপোজিটরির Settings → Pages → Source অংশে "GitHub Actions" নির্বাচন করুন। এরপর main ব্রাঞ্চে পুশ করলে ১–২ মিনিটের মধ্যে আপনার https://username.github.io/repo/ লিংকটি লাইভ হয়ে যাবে।'
                  : 'In your GitHub repository, go to Settings → Pages → Source and choose "GitHub Actions". After pushing to main, your app deploys automatically at https://<username>.github.io/<repo>/ over HTTPS.'}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-[#222938] bg-[#131720] p-6">
          <div className="flex items-start gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-blue-400" />
            <div>
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'bn' ? '৩. ফোনে CCTV চালু ও অন্য ডিভাইসে দেখা' : '03. Use one phone as CCTV and watch from another'}
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-400">
                <li>
                  {lang === 'bn'
                    ? 'দুইটি ডিভাইসই একই WiFi নেটওয়ার্কে কানেক্ট করুন।'
                    : 'Connect both the camera phone and viewer device to the same WiFi network.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'প্রথম ফোনে GitHub Pages লিংক খুলে Camera ট্যাবে যান এবং Start Camera Broadcast চাপুন।'
                    : 'Open the GitHub Pages URL on the camera phone, go to Camera, and tap Start Camera Broadcast.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'দ্বিতীয় ফোন বা ল্যাপটপে একই লিংক খুলে Viewer ট্যাবে QR কোড স্ক্যান করুন বা ৬ অক্ষরের কোডটি দিন।'
                    : 'Open the same URL on your viewer phone or laptop, go to Viewer, and scan the QR code or enter the 6-character code.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'ব্যাটারি বাঁচাতে Dim Screen বাটন ব্যবহার করুন — স্ক্রিন কালো থাকলেও ক্যামেরা চলতে থাকবে।'
                    : 'Keep the camera phone plugged into power and tap Dim Screen to save battery while streaming continues.'}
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
                {lang === 'bn' ? 'WiFi-তে ইন্টারনেট না থাকলে কী করবেন?' : 'What if your WiFi has no internet access?'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
                {lang === 'bn'
                  ? 'সাধারণ মোডে শুধু পেয়ারিং হ্যান্ডশেকের জন্য PeerJS সিগনালিং ব্যবহৃত হয়, আর ভিডিও সরাসরি লোকাল WiFi দিয়ে যায়। কিন্তু WiFi-তে ইন্টারনেট একদম না থাকলে "Offline WiFi Pairing" ব্যবহার করে সরাসরি Offer/Answer কোড কপি-পেস্ট করেও ভিডিও দেখতে পারবেন।'
                  : 'Standard mode uses PeerJS only to exchange the initial connection handshake, then streams video directly over your local WiFi LAN. If your WiFi router has zero internet access, use Offline WiFi Pairing to exchange Offer and Answer codes directly with zero external servers.'}
              </p>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[#222938] bg-[#131720]">
          <div className="flex items-center justify-between border-b border-[#1e2533] px-5 py-3 text-xs">
            <span className="font-mono text-slate-300">.github/workflows/deploy.yml</span>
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
