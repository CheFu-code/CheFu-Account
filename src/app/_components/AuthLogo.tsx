import Image from "next/image";

export function AuthLogo({ compact = false }: { compact?: boolean }) {
    return (
        <Image
            src="/chefu-logo.png"
            alt="Chefu Technologies"
            width={compact ? 40 : 48}
            height={compact ? 40 : 48}
            className={`${compact ? "mb-4" : "mb-8"} block rounded-xl`}
            unoptimized
            priority
        />
    );
}
