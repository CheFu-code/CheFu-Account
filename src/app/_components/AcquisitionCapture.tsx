"use client";

import { useEffect } from "react";
import { captureAcquisitionSource } from "../../lib/registration-acquisition";

export function AcquisitionCapture() {
    useEffect(() => { captureAcquisitionSource(); }, []);
    return null;
}
