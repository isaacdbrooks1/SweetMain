import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getBusiness } from "@/lib/businesses";
import Streetscape from "@/components/Streetscape";
import PrintButton from "./PrintButton";

type Props = { params: Promise<{ id: string }> };

export const metadata: Metadata = { title: "Window sign · Sweet Main", robots: { index: false } };

// A sign for the shop window or counter. The QR code opens the business's own page,
// so people walking by can find their photos, story and links.
export default async function SignPage({ params }: Props) {
  const { id } = await params;
  const b = await getBusiness(id);
  if (!b) notFound();

  const url = `https://www.sweetmain.com/b/${b.id}`;
  const qr = await QRCode.toString(url, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#1e2420", light: "#ffffff" },
  });

  return (
    <main className="mx-auto max-w-3xl px-4 pt-8 print:max-w-none print:p-0">
      <div className="mb-8 text-center print:hidden">
        <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.01em]">Your window sign</h1>
        <p className="mx-auto mt-2 max-w-[48ch] text-muted">
          Print it and tape it in your window or by the register. The code takes people straight
          to your page on Sweet Main.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <PrintButton />
          <Link href={`/b/${b.id}`} className="btn-secondary">Back to your page</Link>
        </div>
      </div>

      {/* The sign itself: one letter-size page. */}
      <div className="sign mx-auto flex max-w-[640px] flex-col items-center overflow-hidden rounded-[10px] border-2 border-ink text-center print:max-w-none print:rounded-none print:border-0">
        <div className="w-full px-8 pt-10">
          <p className="text-[22px] font-bold sm:text-[26px]">Find us on</p>
          <div className="mt-3">
            <span className="street-sign text-[40px] sm:text-[52px]">Sweet Main</span>
          </div>
        </div>
        <div
          className="mx-auto mt-8 w-56 sm:w-72 [&_svg]:h-auto [&_svg]:w-full"
          role="img"
          aria-label={`QR code for ${url}`}
          dangerouslySetInnerHTML={{ __html: qr }}
        />
        <p className="mt-6 px-8 text-[28px] font-extrabold leading-tight tracking-[-0.01em] sm:text-[34px]">{b.name}</p>
        <p className="mt-2 px-8 text-[19px] text-muted">
          Scan to see our photos, our story and all the ways to support us.
        </p>
        <p className="mt-3 px-8 text-[15px] font-bold">sweetmain.com</p>
        <Streetscape className="mt-8 w-full" />
      </div>
      <p className="mt-6 text-center text-[15px] text-muted print:hidden">
        Your page: <Link href={`/b/${b.id}`} className="font-bold text-brand hover:underline">{url.replace("https://", "")}</Link>
      </p>
    </main>
  );
}
