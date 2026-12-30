package com.kalike.mobile;

import org.junit.Test;
import static org.junit.Assert.*;

public class GmailComposeLinkTest {
    private static final String COMPOSE =
        "https://mail.google.com/mail/?view=cm&fs=1"
            + "&to=student%40example.com"
            + "&su=Referral%20request"
            + "&body=Hello%20there%0ARegards";

    @Test
    public void parsesValidComposeDraft() {
        GmailComposeLink.Draft draft = GmailComposeLink.parse(COMPOSE);
        assertNotNull(draft);
        assertEquals("student@example.com", draft.recipient);
        assertEquals("Referral request", draft.subject);
        assertEquals("Hello there\nRegards", draft.body);
    }

    @Test
    public void rejectsInboxInsteadOfCompose() {
        assertNull(GmailComposeLink.parse("https://mail.google.com/mail/u/0/#inbox"));
    }

    @Test
    public void rejectsForeignHost() {
        assertNull(GmailComposeLink.parse(
            "https://evil.example/mail/?view=cm&to=a%40example.com&su=Hi&body=Hello"
        ));
    }

    @Test
    public void rejectsMissingRecipientOrBody() {
        assertNull(GmailComposeLink.parse(
            "https://mail.google.com/mail/?view=cm&su=Hi&body=Hello"
        ));
        assertNull(GmailComposeLink.parse(
            "https://mail.google.com/mail/?view=cm&to=a%40example.com&su=Hi"
        ));
    }

    @Test
    public void rejectsOversizedDraftBody() {
        StringBuilder body = new StringBuilder();
        for (int i = 0; i < 12001; i++) body.append('x');
        String url = "https://mail.google.com/mail/?view=cm"
            + "&to=a%40example.com&su=Hi&body=" + body;
        assertNull(GmailComposeLink.parse(url));
    }
}
