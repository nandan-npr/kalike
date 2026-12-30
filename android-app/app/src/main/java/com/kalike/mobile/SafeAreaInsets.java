package com.kalike.mobile;

/** Computes a non-overlapping content rectangle from Android system insets. */
final class SafeAreaInsets {
    private SafeAreaInsets() {}

    static int[] calculate(
        int barLeft, int barTop, int barRight, int barBottom,
        int cutoutLeft, int cutoutTop, int cutoutRight, int cutoutBottom,
        int imeBottom, boolean imeVisible
    ) {
        int left = Math.max(barLeft, cutoutLeft);
        int top = Math.max(barTop, cutoutTop);
        int right = Math.max(barRight, cutoutRight);
        int bottom = Math.max(barBottom, cutoutBottom);
        if (imeVisible) {
            bottom = Math.max(bottom, imeBottom);
        }
        return new int[]{left, top, right, bottom};
    }
}
