import {
  CertificateItem,
  CodingProfile,
  EducationProfile,
  PortfolioProfile,
  ProjectItem,
  ResumeDocument,
  SemesterRecord,
  SkillItem,
} from '../types/portfolio';

export const DEFAULT_PROFILE: PortfolioProfile = {
  name: 'Arjun Selvam',
  role: 'Aspiring Software Developer',
  headline: 'B.Tech CSBS Student · Building Clean Web & AI-Assisted Software',
  intro:
    "Undergraduate Computer Science and Business Systems student at St. Joseph's College of Engineering, Chennai. Passionate about structured problem solving, web engineering, and building practical software products.",
  bio: "I am Arjun Selvam, an undergraduate student pursuing B.Tech in Computer Science and Business Systems (CSBS) at St. Joseph's College of Engineering, Chennai.\n\nI enjoy strengthening my programming foundations in Python, C, Java, and web technologies while solving algorithmic challenges and turning ideas into clean, usable web applications.",
  location: 'Chennai, Tamil Nadu',
  email: 'arjunselvam0618@gmail.com',
  githubUrl: 'https://github.com/Arjun1806',
  linkedinUrl: 'https://www.linkedin.com/in/arjun18062008',
  avatarUrl: '/src/assets/images/arjun_profile_portrait_1796608089541.jpg',
  careerGoals:
    'To grow into a versatile software engineer building reliable, scalable applications and intelligent systems while continuously deepening core computer science fundamentals.',
  availability:
    'Open to software engineering internships, technical collaborations, and freelance web development.',
  technicalInterests: [
    'Full-Stack Web Development',
    'Data Structures & Algorithms',
    'Artificial Intelligence & Machine Learning',
    'Database Systems & SQL',
  ],
  strengths: [
    'Structured Analytical Thinking',
    'Consistent Daily Practice',
    'Clear Technical Communication',
    'Collaborative Team Execution',
  ],
  primaryCtaLabel: 'Explore Projects',
  primaryCtaTarget: 'projects',
  secondaryCtaLabel: 'Download Resume',
  secondaryCtaTarget: 'resume-download',
  heroCohortLabel: 'Class of 2029',
  heroHighlightAvailability: 'Internships & Freelance',
};

export const DEFAULT_SKILLS: SkillItem[] = [
  {
    id: 'skill-python',
    name: 'Python',
    category: 'technical',
    subGroup: 'languages',
    level: 'Upper-Intermediate',
    description:
      'Primary language for algorithmic problem solving, scripting, data handling, and backend prototypes.',
    order: 1,
    isPublic: true,
  },
  {
    id: 'skill-c',
    name: 'C',
    category: 'technical',
    subGroup: 'languages',
    level: 'Intermediate',
    description:
      'Foundational procedural programming, pointers, memory concepts, and core academic problem solving.',
    order: 2,
    isPublic: true,
  },
  {
    id: 'skill-java',
    name: 'Java',
    category: 'technical',
    subGroup: 'languages',
    level: 'Intermediate',
    description:
      'Object-oriented programming principles, collections, and structured application logic.',
    order: 3,
    isPublic: true,
  },
  {
    id: 'skill-html',
    name: 'HTML',
    category: 'technical',
    subGroup: 'frontend',
    level: 'Upper-Intermediate',
    description:
      'Semantic document structure, accessible markup, and clean page architecture.',
    order: 4,
    isPublic: true,
  },
  {
    id: 'skill-css',
    name: 'CSS',
    category: 'technical',
    subGroup: 'frontend',
    level: 'Intermediate',
    description:
      'Responsive layouts using Flexbox and Grid, typography systems, and modern UI styling.',
    order: 5,
    isPublic: true,
  },
  {
    id: 'skill-javascript',
    name: 'JavaScript',
    category: 'technical',
    subGroup: 'frontend',
    level: 'Intermediate',
    description:
      'Interactive browser behavior, DOM manipulation, asynchronous flows, and web application logic.',
    order: 6,
    isPublic: true,
  },
  {
    id: 'skill-sql',
    name: 'SQL',
    category: 'technical',
    subGroup: 'database',
    level: 'Pre-Intermediate',
    description:
      'Relational schema design, structured queries, filtering, joins, and persistent data modeling.',
    order: 7,
    isPublic: true,
  },
  {
    id: 'soft-problem-solving',
    name: 'Problem Solving',
    category: 'soft',
    level: 'Upper-Intermediate',
    description:
      'Breaking complex requirements and algorithmic tasks into clear, testable steps.',
    order: 8,
    isPublic: true,
  },
  {
    id: 'soft-communication',
    name: 'Communication',
    category: 'soft',
    level: 'Intermediate',
    description:
      'Explaining technical concepts and project decisions clearly in academic and team settings.',
    order: 9,
    isPublic: true,
  },
  {
    id: 'soft-teamwork',
    name: 'Teamwork',
    category: 'soft',
    level: 'Upper-Intermediate',
    description:
      'Collaborating effectively across design, implementation, and review workflows.',
    order: 10,
    isPublic: true,
  },
  {
    id: 'soft-adaptability',
    name: 'Adaptability',
    category: 'soft',
    level: 'Upper-Intermediate',
    description:
      'Picking up new tools, frameworks, and engineering workflows quickly as project needs evolve.',
    order: 11,
    isPublic: true,
  },
  {
    id: 'soft-time-management',
    name: 'Time Management',
    category: 'soft',
    level: 'Intermediate',
    description:
      'Balancing university coursework, competitive coding practice, and hands-on builds consistently.',
    order: 12,
    isPublic: true,
  },
  {
    id: 'learn-ai-ml',
    name: 'Artificial Intelligence & Machine Learning',
    category: 'learning',
    level: 'Pre-Intermediate',
    description:
      'Exploring foundational machine learning concepts, model evaluation, and applied AI workflows.',
    learningCategory: 'AI & Machine Learning',
    learningStatus: 'Currently Exploring',
    icon: 'brain',
    order: 13,
    isPublic: true,
  },
  {
    id: 'learn-dsa',
    name: 'Data Structures & Algorithms',
    category: 'learning',
    level: 'Intermediate',
    description:
      'Practicing arrays, trees, graphs, recursion, and dynamic programming across coding platforms.',
    learningCategory: 'Algorithms & Problem Solving',
    learningStatus: 'Currently Exploring',
    icon: 'branch',
    order: 14,
    isPublic: true,
  },
  {
    id: 'learn-os',
    name: 'Operating Systems',
    category: 'learning',
    level: 'Elementary',
    description:
      'Studying process scheduling, memory management, concurrency, and system fundamentals.',
    learningCategory: 'Core Computer Science',
    learningStatus: 'Currently Exploring',
    icon: 'cpu',
    order: 15,
    isPublic: true,
  },
  {
    id: 'learn-networks',
    name: 'Computer Networks',
    category: 'learning',
    level: 'Elementary',
    description:
      'Understanding HTTP, TCP/IP, DNS, and how modern web applications communicate reliably.',
    learningCategory: 'Core Computer Science',
    learningStatus: 'Currently Exploring',
    icon: 'globe',
    order: 16,
    isPublic: true,
  },
  {
    id: 'learn-problem-solving',
    name: 'Competitive Problem Solving',
    category: 'learning',
    level: 'Intermediate',
    description:
      'Building speed and accuracy on timed contests and structured algorithmic challenges.',
    learningCategory: 'Algorithms & Problem Solving',
    learningStatus: 'Currently Exploring',
    icon: 'lightbulb',
    order: 17,
    isPublic: true,
  },
];

export const DEFAULT_CODING_PROFILES: CodingProfile[] = [
  {
    id: 'cp-leetcode',
    platform: 'LeetCode',
    username: 'Arjun Selvam',
    profileUrl: 'https://leetcode.com/u/8qCxLFlAKZ/',
    order: 1,
    isPublic: true,
  },
  {
    id: 'cp-skillrack',
    platform: 'SkillRack',
    username: 'ARJUN S',
    profileUrl:
      'https://www.skillrack.com/faces/resume.xhtml?id=537375&key=efa24573528d3b4a19f2d2d58598fb85bb63e0ef',
    order: 2,
    isPublic: true,
  },
  {
    id: 'cp-hackerrank',
    platform: 'HackerRank',
    username: 'Arjun Selvam',
    profileUrl: 'https://www.hackerrank.com/profile/arjun_selvam18',
    order: 3,
    isPublic: true,
  },
  {
    id: 'cp-gfg',
    platform: 'GeeksforGeeks',
    username: 'Arjun Selvam',
    profileUrl: 'https://www.geeksforgeeks.org/profile/arjunsesnya?tab=overview',
    order: 4,
    isPublic: true,
  },
  {
    id: 'cp-atcoder',
    platform: 'AtCoder',
    username: 'Arjun1806',
    profileUrl: 'https://atcoder.jp/users/Arjun1806',
    order: 5,
    isPublic: true,
  },
  {
    id: 'cp-codeforces',
    platform: 'Codeforces',
    username: 'Arjun180608',
    profileUrl: 'https://codeforces.com/profile/Arjun180608',
    order: 6,
    isPublic: true,
  },
  {
    id: 'cp-codechef',
    platform: 'CodeChef',
    username: 'arjun_2008_06',
    profileUrl: 'https://www.codechef.com/users/arjun_2008_06',
    order: 7,
    isPublic: true,
  },
];

export const DEFAULT_PROJECTS: ProjectItem[] = [
  {
    id: 'proj-smartbus-ai',
    title: 'SmartBus AI',
    shortDescription:
      'Intelligent transit assistance web app designed for real-time route clarity, schedule guidance, and commuter convenience.',
    fullDetails:
      'SmartBus AI focuses on helping daily commuters navigate bus routes, stop sequences, and estimated transit guidance through a clean, responsive interface.',
    overview:
      'An AI-assisted public transit helper built to simplify route discovery and commuter planning with an approachable interface.',
    problemStatement:
      'Urban bus commuters often struggle to find clear stop-by-stop route options and estimated travel schedules quickly.',
    solution:
      'Designed an interactive route exploration workflow with structured stop lookups and clear visual status feedback.',
    keyFeatures: [
      'Route and stop lookup interface',
      'Clean commuter-friendly dashboard layout',
      'Responsive design across desktop and mobile viewports',
    ],
    technologies: ['React', 'TypeScript', 'Tailwind CSS', 'Vite'],
    roleIntro: 'Solo Developer & Designer',
    roleContributions: [
      'Designed the commuter workflow and responsive UI components',
      'Built structured route state management and interactive filtering',
    ],
    challengesAndLearning: [
      'Structuring multi-stop route data for fast client-side lookup',
      'Keeping dense transit information readable on small mobile screens',
    ],
    status: 'Working Prototype',
    statusDetail: 'Active prototype showcasing commuter route planning and UI architecture.',
    githubUrl: 'https://github.com/Arjun1806',
    liveUrl: '',
    imageUrl: '/src/assets/images/project_smartbus_ai_1796608089465.jpg',
    featured: true,
    order: 1,
    isPublic: true,
  },
  {
    id: 'proj-apex-cart',
    title: 'Apex Cart',
    shortDescription:
      'Modern e-commerce storefront experience featuring curated product browsing, category filtering, and interactive cart management.',
    fullDetails:
      'Apex Cart demonstrates clean storefront design, dynamic cart state calculations, and intuitive product discovery.',
    overview:
      'A responsive e-commerce web application built around clean product cards, category filtering, and smooth cart state updates.',
    problemStatement:
      'Many sample storefront templates feel cluttered and lack responsive cart feedback during product browsing.',
    solution:
      'Implemented a focused catalog grid with instant quantity controls, live subtotal updates, and clean visual hierarchy.',
    keyFeatures: [
      'Dynamic shopping cart with quantity and subtotal updates',
      'Category-based product filtering',
      'Responsive storefront card layout',
    ],
    technologies: ['HTML', 'CSS', 'JavaScript', 'React'],
    roleIntro: 'Frontend Developer',
    roleContributions: [
      'Built the product catalog layout and interactive cart state logic',
      'Refined spacing, typography, and mobile responsiveness',
    ],
    challengesAndLearning: [
      'Managing cart item quantities and derived totals cleanly',
      'Designing consistent card proportions across varying product titles',
    ],
    status: 'Completed',
    statusDetail: 'Completed frontend storefront build.',
    githubUrl: 'https://github.com/Arjun1806',
    liveUrl: '',
    imageUrl: '/src/assets/images/project_apex_cart_1796608089809.jpg',
    featured: false,
    order: 2,
    isPublic: true,
  },
  {
    id: 'proj-tamil-suvai',
    title: 'Tamil Suvai',
    shortDescription:
      'Warm culinary discovery showcase highlighting traditional South Indian recipes, regional flavors, and structured meal browsing.',
    fullDetails:
      'Tamil Suvai celebrates traditional Tamil cuisine through structured recipe cards, ingredient breakdowns, and an inviting editorial layout.',
    overview:
      'An editorial recipe and culinary showcase highlighting regional Tamil dishes with clear preparation steps and ingredients.',
    problemStatement:
      'Traditional regional recipes are often scattered across cluttered pages that are difficult to read while cooking.',
    solution:
      'Created a calm, distraction-free culinary showcase organizing dishes by category with legible step-by-step presentation.',
    keyFeatures: [
      'Curated regional dish showcase',
      'Clean ingredient and preparation presentation',
      'Mobile-friendly editorial reading experience',
    ],
    technologies: ['HTML', 'CSS', 'JavaScript'],
    roleIntro: 'Creator & Frontend Developer',
    roleContributions: [
      'Curated dish structure and built responsive layout templates',
      'Styled warm editorial typography and imagery presentation',
    ],
    challengesAndLearning: [
      'Balancing rich food photography with fast-loading responsive grids',
      'Maintaining clear visual hierarchy for recipe details',
    ],
    status: 'Completed',
    statusDetail: 'Completed culinary web showcase.',
    githubUrl: 'https://github.com/Arjun1806',
    liveUrl: '',
    imageUrl: '/src/assets/images/project_tamil_suvai_1796608090527.jpg',
    featured: false,
    order: 3,
    isPublic: true,
  },
];

export const DEFAULT_EDUCATION: EducationProfile = {
  tenthSchoolName: 'Government Boys Hr. Sec. School, Thiyagadurugam',
  tenthPercentage: '71.2%',
  tenthMarksheetUrl: '',
  tenthMarksheetName: '',
  twelfthSchoolName: 'Mount Park Hr. Sec. School, Thiyagadurugam',
  twelfthPercentage: '85.16%',
  twelfthMarksheetUrl: '',
  twelfthMarksheetName: '',
  collegeName: "St. Joseph's College of Engineering",
  collegeLocation: 'Chennai, Tamil Nadu',
  degree: 'B.Tech – Computer Science and Business Systems (CSBS)',
  duration: '2025–2029',
  currentYear: '2nd Year',
  currentCgpa: '8.43',
};

export const DEFAULT_SEMESTERS: SemesterRecord[] = Array.from({ length: 8 }, (_, idx) => {
  const semesterNumber = idx + 1;
  return {
    id: `sem-${semesterNumber}`,
    semesterNumber,
    sgpa: '',
    marksheetUrl: '',
    marksheetName: '',
    isPublic: true,
  };
});

export const DEFAULT_CERTIFICATES: CertificateItem[] = [];

export const DEFAULT_RESUME: ResumeDocument = {
  fileName: '',
  fileUrl: '',
};
