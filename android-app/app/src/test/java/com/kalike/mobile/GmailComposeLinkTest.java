package com.kalike.mobile;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertNotNull;

import org.junit.Test;

public final class GmailComposeLinkTest {
    @Test
    public void parsesPreparedGmailComposeUrl() {
        String url = "https://mail.google.com/mail/?view=cm&fs=1"
            + "&to=meera%40gmail.com"
            + "&su=Career+Guidance+%2F+Referral+Inquiry"
            + "&body=Dear+Meera%2C%0A%0AMy+name+is+%5BYour+Name%5D.";

        GmailComposeLink.Draft draft = GmailComposeLink.parse(url);

        assertNotNull(draft);
        assertEquals("meera@gmail.com", draft.recipient);
        assertEquals("Career Guidance / Referral Inquiry", draft.subject);
        assertEquals("Dear Meera,\n\nMy name is [Your Name].", draft.body);
    }

    @Test
    public void doesNotTreatGmailInboxAsAnEmailDraft() {
        assertNull(GmailComposeLink.parse("https://mail.google.com/mail/u/0/#inbox"));
        assertNull(GmailComposeLink.parse("https://mail.google.com/mail/?view=inbox"));
    }

    @Test
    public void rejectsNonGmailHosts() {
        assertNull(GmailComposeLink.parse(
            "https://evil.example/mail/?view=cm&to=meera%40gmail.com&su=Hi&body=Hello"
        ));
    }

    @Test
    public void rejectsComposeLinksWithoutAValidRecipientOrBody() {
        assertNull(GmailComposeLink.parse(
            "https://mail.google.com/mail/?view=cm&to=bad-address&su=Hi&body=Hello"
        ));
        assertNull(GmailComposeLink.parse(
            "https://mail.google.com/mail/?view=cm&to=meera%40gmail.com&su=Hi"
        ));
    }
}
