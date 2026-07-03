"use client";

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface FaqItem {
  value: string;
  question: string;
  answer: string;
}

const faqs: readonly FaqItem[] = [
  {
    value: "shipping",
    question: "How long does shipping take?",
    answer:
      "Standard orders ship within 1-2 business days and arrive in 3-5 business days. Express shipping is available at checkout for next-day delivery.",
  },
  {
    value: "returns",
    question: "What is your return policy?",
    answer:
      "You can return any unused item within 30 days of delivery for a full refund. We cover the return shipping for orders within the continental US.",
  },
  {
    value: "support",
    question: "How do I contact support?",
    answer:
      "Our team is available 24/7 via live chat and email at support@grovia.dev. Most questions receive a reply within a couple of hours.",
  },
];

export default function AccordionDemo() {
  return (
    <Accordion
      type="single"
      collapsible
      defaultValue="shipping"
      className="w-full max-w-md"
    >
      {faqs.map((faq) => (
        <AccordionItem key={faq.value} value={faq.value}>
          <AccordionTrigger>{faq.question}</AccordionTrigger>
          <AccordionContent>{faq.answer}</AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
