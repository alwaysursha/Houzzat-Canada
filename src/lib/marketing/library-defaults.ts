import type {
  LeadIntent,
  LeadStatus,
  MarketingCampaignChannel,
  MarketingOutreachClass,
  MarketingStepChannel,
  MarketingTriggerKind,
} from "@prisma/client";

export type PlatformLibraryStep = {
  channel: MarketingStepChannel;
  delayMinutes: number;
  subject?: string;
  body: string;
  intent?: LeadIntent | null;
};

export type PlatformLibraryCampaign = {
  libraryKey: string;
  name: string;
  description: string;
  channel: MarketingCampaignChannel;
  pipelineStage: LeadStatus | null;
  intent: LeadIntent | null;
  triggerKind: MarketingTriggerKind;
  triggerEvent: string | null;
  triggerActive: boolean;
  outreachClass: MarketingOutreachClass;
  pauseOnReply: boolean;
  steps: PlatformLibraryStep[];
};

const DAY = 24 * 60;

export const PLATFORM_LIBRARY_DEFAULTS: PlatformLibraryCampaign[] = [
  {
    libraryKey: "new_buyer_welcome",
    name: "New Buyer Welcome",
    description:
      "Introductory buyer outreach after a new lead is created. Stops when the lead leaves New Lead or replies.",
    channel: "COMBINED",
    pipelineStage: "NEW_LEAD",
    intent: "BUYER",
    triggerKind: "STAGE_ENTRY",
    triggerEvent: null,
    triggerActive: true,
    outreachClass: "INTRODUCTORY",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Welcome — {{agentName}} at {{businessName}}",
        body: "Hi {{firstName}},\n\nThank you for reaching out. I am {{agentName}} with {{businessName}}, and I will help you search for the right home.\n\nYou can browse listings anytime at {{websiteUrl}}. Reply to this email or text me if you already have a neighbourhood or budget in mind.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 15,
        body: "Hi {{firstName}}, this is {{agentName}} with {{businessName}}. I just sent a welcome email and I am here to help with your home search. Reply anytime.",
      },
      {
        channel: "EMAIL",
        delayMinutes: 2 * DAY,
        subject: "How to search homes on {{businessName}}",
        body: "Hi {{firstName}},\n\nWhen you are ready, {{websiteUrl}} lets you save searches, watch properties, and request showings. Tell me the areas, price range, and must-haves that matter most and I will narrow the list.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 4 * DAY,
        body: "Hi {{firstName}}, {{agentName}} here. What type of home and area are you hoping to find? A short reply is enough and I will follow up.",
      },
      {
        channel: "EMAIL",
        delayMinutes: 7 * DAY,
        subject: "Buyer guidance from {{businessName}}",
        body: "Hi {{firstName}},\n\nA few buyer notes that usually help: get a clear budget, pick two or three target areas, and tour homes that match the must-haves first. I can walk you through recent sales and current listings whenever you are ready.\n\n{{agentName}}\n{{businessName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 10 * DAY,
        body: "Hi {{firstName}}, just checking in from {{businessName}}. If you still want help with your search, reply with a good time to talk.",
      },
      {
        channel: "TASK",
        delayMinutes: 14 * DAY,
        subject: "Review new buyer lead",
        body: "Review this new buyer lead and decide the next personal follow-up.",
      },
    ],
  },
  {
    libraryKey: "new_seller_welcome",
    name: "New Seller Welcome",
    description:
      "Introductory seller outreach after a new lead is created. Stops when the lead leaves New Lead or replies.",
    channel: "COMBINED",
    pipelineStage: "NEW_LEAD",
    intent: "SELLER",
    triggerKind: "STAGE_ENTRY",
    triggerEvent: null,
    triggerActive: true,
    outreachClass: "INTRODUCTORY",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Welcome — selling with {{businessName}}",
        body: "Hi {{firstName}},\n\nThank you for contacting {{businessName}}. I am {{agentName}}, and I can help you understand pricing, timing, and the next steps to sell.\n\nIf you already have a property address or timeline, reply and I will prepare a practical plan.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 15,
        body: "Hi {{firstName}}, this is {{agentName}} with {{businessName}}. I sent a short welcome email and I am ready to help with your sale. Reply anytime.",
      },
      {
        channel: "EMAIL",
        delayMinutes: 2 * DAY,
        subject: "What happens next if you sell",
        body: "Hi {{firstName}},\n\nMost sellers start with a pricing conversation, a walkthrough, and a simple marketing plan. {{websiteUrl}} also shows current local listings so you can see how nearby homes are positioned.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 4 * DAY,
        body: "Hi {{firstName}}, {{agentName}} here. Are you hoping to sell soon, or are you still gathering information? A one-line reply is perfect.",
      },
      {
        channel: "EMAIL",
        delayMinutes: 7 * DAY,
        subject: "Seller guidance from {{businessName}}",
        body: "Hi {{firstName}},\n\nThe most useful seller prep is usually small: declutter, note recent updates, and review recent neighbourhood sales. I can prepare a local snapshot when you want it.\n\n{{agentName}}\n{{businessName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 10 * DAY,
        body: "Hi {{firstName}}, checking in from {{businessName}}. If you would like a pricing conversation, reply with a good time.",
      },
      {
        channel: "TASK",
        delayMinutes: 14 * DAY,
        subject: "Review new seller lead",
        body: "Review this new seller lead and decide the next personal follow-up.",
      },
    ],
  },
  {
    libraryKey: "attempted_contact_follow_up",
    name: "Attempted Contact Follow-up",
    description:
      "Follow-up after an unsuccessful first contact. Does not repeat welcome messages.",
    channel: "COMBINED",
    pipelineStage: "ATTEMPTED_CONTACT",
    intent: null,
    triggerKind: "STAGE_ENTRY",
    triggerEvent: null,
    triggerActive: true,
    outreachClass: "FOLLOW_UP",
    pauseOnReply: true,
    steps: [
      {
        channel: "SMS",
        delayMinutes: 1 * DAY,
        body: "Hi {{firstName}}, {{agentName}} with {{businessName}} following up on my earlier attempt to reach you. Is there a better time to connect?",
      },
      {
        channel: "EMAIL",
        delayMinutes: 3 * DAY,
        subject: "Happy to help with your search",
        body: "Hi {{firstName}},\n\nI tried to reach you and wanted to offer help without crowding your inbox. If you share a preferred area, budget, or selling timeline, I will send a short, relevant update.\n\n{{agentName}}\n{{businessName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 7 * DAY,
        body: "Hi {{firstName}}, {{agentName}} here. What time of day is usually best for a quick call?",
      },
      {
        channel: "EMAIL",
        delayMinutes: 14 * DAY,
        subject: "A few local real estate notes",
        body: "Hi {{firstName}},\n\nIf you are still exploring, I can send recent listings or a short market snapshot for the area you care about. Reply with the neighbourhood and I will keep it specific.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 21 * DAY,
        body: "Hi {{firstName}}, {{agentName}} with {{businessName}}. Have your plans changed, or would you still like help? Reply STOP to opt out of texts.",
      },
      {
        channel: "TASK",
        delayMinutes: 30 * DAY,
        subject: "Attempted contact follow-up",
        body: "Review this attempted-contact lead and decide whether a personal follow-up is still appropriate.",
      },
    ],
  },
  {
    libraryKey: "home_valuation_follow_up",
    name: "Home Valuation Follow-up",
    description: "Follow-up after a verified home valuation request.",
    channel: "COMBINED",
    pipelineStage: "NEW_LEAD",
    intent: "SELLER",
    triggerKind: "EVENT",
    triggerEvent: "HOME_VALUATION",
    triggerActive: true,
    outreachClass: "FOLLOW_UP",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Your home valuation request",
        body: "Hi {{firstName}},\n\nThank you for requesting a home valuation from {{businessName}}. I am {{agentName}}, and I will review the property details and follow up with a practical pricing conversation.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 1 * DAY,
        body: "Hi {{firstName}}, {{agentName}} with {{businessName}}. I received your valuation request and can walk you through the numbers when you are free.",
      },
    ],
  },
  {
    libraryKey: "cold_lead_reengagement",
    name: "Cold Lead Re-engagement",
    description:
      "Optional re-engagement for leads that remain in Attempted Contact. Inactive until a tenant enables it.",
    channel: "COMBINED",
    pipelineStage: "ATTEMPTED_CONTACT",
    intent: null,
    triggerKind: "MANUAL",
    triggerEvent: null,
    triggerActive: false,
    outreachClass: "NURTURE",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Still happy to help",
        body: "Hi {{firstName}},\n\nI have not wanted to crowd you. If a home search or sale is still on your mind, reply and I will pick up from there.\n\n{{agentName}}\n{{businessName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 3 * DAY,
        body: "Hi {{firstName}}, {{agentName}} with {{businessName}}. If you still want help, reply and I will follow up. Reply STOP to opt out.",
      },
    ],
  },
  {
    libraryKey: "welcome_back",
    name: "Welcome Back",
    description: "Manual welcome-back campaign for a returning lead.",
    channel: "EMAIL",
    pipelineStage: null,
    intent: null,
    triggerKind: "MANUAL",
    triggerEvent: null,
    triggerActive: false,
    outreachClass: "NURTURE",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Welcome back to {{businessName}}",
        body: "Hi {{firstName}},\n\nWelcome back. I am {{agentName}} with {{businessName}}. If you would like updated listings or a fresh conversation, reply and I will help.\n\n{{websiteUrl}}",
      },
    ],
  },
  {
    libraryKey: "viewing_follow_up",
    name: "Viewing Follow-up",
    description: "Follow-up after a verified appointment is marked met.",
    channel: "EMAIL",
    pipelineStage: "APPT_MET",
    intent: null,
    triggerKind: "STAGE_ENTRY",
    triggerEvent: null,
    triggerActive: true,
    outreachClass: "SERVICE",
    pauseOnReply: false,
    steps: [
      {
        channel: "TASK",
        delayMinutes: 0,
        subject: "Viewing follow-up",
        body: "Follow up after the viewing or consultation and record the next step.",
      },
      {
        channel: "EMAIL",
        delayMinutes: 1 * DAY,
        subject: "Thank you for meeting",
        body: "Hi {{firstName}},\n\nThank you for meeting with me. If you have questions about the home or the next step, reply and I will help.\n\n{{agentName}}\n{{businessName}}",
      },
    ],
  },
  {
    libraryKey: "open_house_follow_up",
    name: "Open House Follow-up",
    description: "Follow-up after a verified open house lead source.",
    channel: "COMBINED",
    pipelineStage: "NEW_LEAD",
    intent: null,
    triggerKind: "EVENT",
    triggerEvent: "OPEN_HOUSE",
    triggerActive: true,
    outreachClass: "FOLLOW_UP",
    pauseOnReply: true,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Thank you for visiting",
        body: "Hi {{firstName}},\n\nThank you for attending the open house. I am {{agentName}} with {{businessName}}. If you would like more details or a private showing, reply and I will arrange it.\n\n{{agentName}}",
      },
      {
        channel: "SMS",
        delayMinutes: 1 * DAY,
        body: "Hi {{firstName}}, {{agentName}} with {{businessName}}. Thanks again for coming to the open house. Reply if you would like a private showing.",
      },
    ],
  },
  {
    libraryKey: "long_term_buyer_nurture",
    name: "Long-term Buyer Nurture",
    description: "Optional longer-term buyer nurture. Inactive until enabled.",
    channel: "EMAIL",
    pipelineStage: "CONTACTED",
    intent: "BUYER",
    triggerKind: "MANUAL",
    triggerEvent: null,
    triggerActive: false,
    outreachClass: "SERVICE",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Homes and next steps",
        body: "Hi {{firstName}},\n\nI can keep sending relevant listings and answer questions as you compare homes. Tell me if your timing or target area has changed.\n\n{{agentName}}\n{{businessName}}",
      },
    ],
  },
  {
    libraryKey: "homeowner_market_updates",
    name: "Homeowner Market Updates",
    description:
      "Optional market updates for past clients. Requires a tenant to activate it.",
    channel: "EMAIL",
    pipelineStage: "PAST_CLIENT",
    intent: null,
    triggerKind: "MANUAL",
    triggerEvent: null,
    triggerActive: false,
    outreachClass: "RELATIONSHIP",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "A local market update from {{businessName}}",
        body: "Hi {{firstName}},\n\nHere is a short local market note from {{businessName}}. If you would like a current estimate or a neighbourhood snapshot, reply and I will prepare one.\n\n{{agentName}}",
      },
    ],
  },
  {
    libraryKey: "past_client_follow_up",
    name: "Past Client Follow-up",
    description: "Optional relationship follow-up after a client becomes past client.",
    channel: "EMAIL",
    pipelineStage: "PAST_CLIENT",
    intent: null,
    triggerKind: "STAGE_ENTRY",
    triggerEvent: null,
    triggerActive: true,
    outreachClass: "RELATIONSHIP",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 7 * DAY,
        subject: "Thank you from {{businessName}}",
        body: "Hi {{firstName}},\n\nThank you again for working with {{businessName}}. If you need anything after the move, or know someone who could use help, I am here.\n\n{{agentName}}",
      },
    ],
  },
  {
    libraryKey: "closing_anniversary",
    name: "Closing Anniversary",
    description:
      "Anniversary template. Trigger stays inactive until a verified closing date exists.",
    channel: "EMAIL",
    pipelineStage: "PAST_CLIENT",
    intent: null,
    triggerKind: "EVENT",
    triggerEvent: "CLOSING_ANNIVERSARY",
    triggerActive: false,
    outreachClass: "RELATIONSHIP",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Happy anniversary from {{businessName}}",
        body: "Hi {{firstName}},\n\nHappy anniversary of your closing. I hope the home is treating you well. If you ever want a market update, I am glad to help.\n\n{{agentName}}\n{{businessName}}",
      },
    ],
  },
  {
    libraryKey: "birthday_wishes",
    name: "Birthday Wishes",
    description:
      "Birthday template. Trigger stays inactive until a verified birthday exists.",
    channel: "EMAIL",
    pipelineStage: "PAST_CLIENT",
    intent: null,
    triggerKind: "EVENT",
    triggerEvent: "BIRTHDAY",
    triggerActive: false,
    outreachClass: "RELATIONSHIP",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "Happy birthday from {{businessName}}",
        body: "Hi {{firstName}},\n\nHappy birthday from all of us at {{businessName}}. I hope the day is a good one.\n\n{{agentName}}",
      },
    ],
  },
  {
    libraryKey: "referral_campaign",
    name: "Referral Campaign",
    description: "Optional referral ask for past clients.",
    channel: "EMAIL",
    pipelineStage: "PAST_CLIENT",
    intent: null,
    triggerKind: "MANUAL",
    triggerEvent: null,
    triggerActive: false,
    outreachClass: "RELATIONSHIP",
    pauseOnReply: false,
    steps: [
      {
        channel: "EMAIL",
        delayMinutes: 0,
        subject: "If someone you know needs help",
        body: "Hi {{firstName}},\n\nIf a friend or family member is thinking about buying or selling, I would be glad to help them with the same care. Thank you for trusting {{businessName}}.\n\n{{agentName}}",
      },
    ],
  },
];
