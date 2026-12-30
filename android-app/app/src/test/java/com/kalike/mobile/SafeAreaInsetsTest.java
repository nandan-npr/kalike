package com.kalike.mobile;

import org.junit.Test;
import static org.junit.Assert.assertArrayEquals;

public class SafeAreaInsetsTest {
    @Test
    public void reservesStatusAndNavigationBars() {
        assertArrayEquals(
            new int[]{0, 28, 0, 24},
            SafeAreaInsets.calculate(0, 28, 0, 24, 0, 0, 0, 0, 0, false)
        );
    }

    @Test
    public void respectsLargerDisplayCutoutInsets() {
        assertArrayEquals(
            new int[]{18, 48, 18, 24},
            SafeAreaInsets.calculate(0, 28, 0, 24, 18, 48, 18, 0, 0, false)
        );
    }

    @Test
    public void keyboardReservesTheLargerBottomInset() {
        assertArrayEquals(
            new int[]{0, 28, 0, 320},
            SafeAreaInsets.calculate(0, 28, 0, 24, 0, 0, 0, 0, 320, true)
        );
    }

    @Test
    public void landscapeCutoutIsReservedOnBothSides() {
        assertArrayEquals(
            new int[]{34, 0, 34, 24},
            SafeAreaInsets.calculate(0, 0, 0, 24, 34, 0, 34, 0, 0, false)
        );
    }
}
