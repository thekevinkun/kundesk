import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
  Img,
} from "@react-email/components";
import { EMAIL_PREVIEW_LOGO_URL } from "./constants";

interface InvitationEmailProps {
  orgName: string;
  inviterName: string | null; // null when Clerk sends no name
  inviteUrl: string; // Clerk's signed accept link
  expiresInDays: number | null;
  logoUrl: string;
}

export default function InvitationEmail({
  orgName,
  inviterName,
  inviteUrl,
  expiresInDays,
  logoUrl,
}: InvitationEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>Kamu diundang bergabung dengan {orgName} di Kundesk</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Img
            src={logoUrl}
            alt="Kundesk"
            width={148}
            height="auto"
            style={{ marginBottom: "32px", display: "block" }}
          />

          <Heading style={styles.heading}>Undangan Bergabung</Heading>

          <Text style={styles.text}>Halo,</Text>

          <Text style={styles.text}>
            <strong>{inviterName ?? "Admin"}</strong> mengundang kamu untuk
            bergabung dengan tim <strong>{orgName}</strong> di Kundesk. Terima
            undangan ini untuk mulai membantu melayani pelanggan bersama KUN.
          </Text>

          <Section style={styles.btnSection}>
            <Button style={styles.button} href={inviteUrl}>
              Terima Undangan →
            </Button>
          </Section>

          <Text style={styles.text}>
            {expiresInDays !== null &&
              `Undangan ini berlaku selama ${expiresInDays} hari. `}
            Jika kamu tidak mengenal pengirimnya, abaikan email ini.
          </Text>

          <Text style={styles.text}>
            Salam,
            <br />
            <strong>Tim Kundesk</strong>
          </Text>

          <Hr style={styles.hr} />
          <Text style={styles.footer}>
            © {new Date().getFullYear()} Kundesk · Bagian dari Kun Borneo ·
            Samarinda, Indonesia
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const styles = {
  body: {
    backgroundColor: "#f8f9fa",
    fontFamily: "'Plus Jakarta Sans', Arial, sans-serif",
    margin: 0,
    padding: 0,
  },
  container: {
    backgroundColor: "#ffffff",
    margin: "40px auto",
    padding: "40px",
    borderRadius: "12px",
    maxWidth: "520px",
    border: "1px solid #e8ecf0",
  },
  heading: {
    fontSize: "20px",
    fontWeight: 700,
    color: "#0f1117",
    letterSpacing: "-0.02em",
    margin: "0 0 20px 0",
    lineHeight: "1.3",
  },
  text: {
    fontSize: "15px",
    color: "#2d3748",
    lineHeight: "1.7",
    margin: "0 0 12px 0",
  },
  btnSection: { margin: "28px 0" },
  button: {
    backgroundColor: "#069494",
    color: "#ffffff",
    fontSize: "14px",
    fontWeight: 700,
    padding: "13px 28px",
    borderRadius: "100px",
    textDecoration: "none",
    display: "inline-block",
  },
  hr: { borderColor: "#e8ecf0", margin: "32px 0 20px 0" },
  footer: { fontSize: "12px", color: "#a0aec0", margin: 0, lineHeight: "1.6" },
} as const;

InvitationEmail.PreviewProps = {
  orgName: "Warung Paco",
  inviterName: "Kevin Mahendra",
  inviteUrl: "http://localhost:3000",
  expiresInDays: null,
  logoUrl: EMAIL_PREVIEW_LOGO_URL,
};
