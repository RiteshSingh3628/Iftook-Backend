import nodemailer from "nodemailer";

const sendEmail = async (email, subject, message) => {
    try {
        const transporter = nodemailer.createTransport({
            service: "Gmail",
            auth: {
                user: process.env.GOOGLE_ACCOUNT,
                pass: process.env.GOOGLE_PASSWORD,
            },
            tls: {
                rejectUnauthorized: false,
            },
        });

        // Email message options
        const mailOptions = {
            from: {
                name: "Iftook",
                address: process.env.GOOGLE_ACCOUNT,
            },
            to: email,
            subject: subject,
            html: message,
        };

        // Send email
        const info = await transporter.sendMail(mailOptions);
        console.log("Email sent:", info.response);
        return true;
    } catch (error) {
        console.error("Error sending email:", error);
        return false;
    }
};

export default { sendEmail };
