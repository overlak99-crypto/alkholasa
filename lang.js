/* English / Arabic switch for student-facing UI */
(function () {
  var LANG = 'ar';
  try { LANG = localStorage.getItem('kh_lang') === 'en' ? 'en' : 'ar'; } catch (e) {}
  window.KH_LANG = LANG;
  window.toggleLang = function () { try { localStorage.setItem('kh_lang', LANG === 'en' ? 'ar' : 'en'); } catch (e) {} location.reload(); };
  if (LANG !== 'en') return;
  var de = document.documentElement;
  de.setAttribute('dir', 'ltr'); de.setAttribute('lang', 'en');

  var D = {
"الرئيسية":"Home","انتظام":"Regular","انتساب":"Distance","بنك الأسئلة":"Question Bank","تواصل معنا":"Contact us","تسجيل الدخول":"Log in","تسجيل الخروج":"Log out","حسابي":"My account","بحث":"Search","تبديل الوضع":"Toggle theme",
"الخلاصة":"Al-Khulasa","الخلاصة | Top Notes - كلية التجارة":"Top Notes - Faculty of Commerce",
"النجاح ليس صدفة، بل هو نتيجة للتخطيط الذكي واختيار المصدر الصحيح للمذاكرة":"Success is no accident; it comes from smart planning and choosing the right study source",
"مرحباً بكم في منصة الخلاصة | Top Notes لكلية التجارة":"Welcome to Al-Khulasa | Top Notes for the Faculty of Commerce",
"موقعك التعليمي الأول لكلية التجارة. جميع ملخصات المواد، شروحات الفيديو المتخصصة، الامتحانات السابقة بالإجابات النموذجية، والأسئلة التفاعلية مجاناً!":"Your first learning site for the Faculty of Commerce. All subject summaries, video explanations, past exams with model answers, and interactive questions, free!",
"اختر مسارك":"Choose your track","روح على القسم المناسب ليك وابدأ المذاكرة":"Go to your section and start studying",
"قسم الانتظام":"Regular section","قسم الانتساب":"Distance section","ملخصات ومواد طلاب الانتظام":"Summaries and materials for regular students","ملخصات ومواد طلاب الانتساب":"Summaries and materials for distance students",
"عرض المحتوى":"View content","إجمالي المواد المتاحة":"Total subjects available","إجمالي المحاضرات المرفوعة":"Total lectures uploaded","👥 عدد المسجلين:":"👥 Registered students:",
"أدواتي":"My tools","مستواي وأوسمتي وسلسلتي":"My level, badges and streak","مميزة وملاحظات ومفضلة وبطاقات":"Starred, notes, favorites and flashcards",
"تواصل معنا مباشرة عبر واتساب وسنرد عليك في أقرب وقت":"Contact us on WhatsApp and we will reply soon","راسلنا على واتساب":"Message us on WhatsApp","راسل الإدارة":"Message admin","رسائل الطلاب":"Student messages",
"هل لديك سؤال أو اقتراح؟":"Have a question or suggestion?","نحن هنا لمساعدتك في أي استفسار":"We are here to help with any inquiry","الاستفسارات والاقتراحات":"Inquiries and suggestions",
"اكتب رسالتك...":"Write your message...","اكتب رسالتك هنا...":"Write your message here...","إرسال":"Send","إرسال الرسالة":"Send message",
"الامتحانات السابقة":"Past exams","امتحانات سابقة":"Past exams","نماذج وامتحانات السنين اللي فاتت":"Models and exams from previous years","اختر المادة وهتلاقي امتحاناتها السابقة":"Choose a subject to find its past exams",
"بنك الأسئلة والاختبارات التفاعلية":"Question bank and interactive quizzes","اختبر نفسك بتصحيح تلقائي":"Test yourself with auto-grading","اختر الاختبار وابدأ الحل للتقييم والتصحيح التلقائي":"Choose a quiz and start for automatic grading",
"أسئلة عشوائية":"Random questions","وقت صارم وأسئلة عشوائية":"Strict time and random questions","امتحان حقيقي":"Real exam","تحدي الأسبوع":"Weekly challenge","🏆 تحدي الأسبوع":"🏆 Weekly challenge",
"🔍 ابحث عن مادة...":"🔍 Search for a subject...","🔍 ابحث عن محاضرة...":"🔍 Search for a lecture...","🔍 ابحث عن اختبار...":"🔍 Search for a quiz...","🔍 ابحث عن مادة أو محاضرة...":"🔍 Search for a subject or lecture...","بحث في الموقع":"Search the site",
"⭐ المهم للامتحان فقط":"⭐ Important for the exam only","⭐ أسئلة مميزة":"⭐ Starred questions","❤️ المفضلة":"❤️ Favorites","📝 ملاحظاتي":"📝 My notes","📅 جدول المذاكرة":"📅 Study plan","📝 صانع الملخصات":"📝 Summary maker","💬 المجتمع":"💬 Community",
"جدول المذاكرة":"Study plan","المجتمع":"Community","صانع الملخصات":"Summary maker","الدردشة":"Chat",
"اتكلم مع زمايلك بأدب. ممنوع الشتايم والروابط وأرقام التليفونات.":"Chat politely with your classmates. No swearing, links or phone numbers.",
"رجوع":"Back","رجوع للمادة":"Back to subject","رجوع للأسئلة":"Back to questions","→ رجوع":"← Back","إغلاق":"Close","إلغاء":"Cancel","حفظ":"Save","تم":"Done","تجاهل":"Dismiss","تخطي":"Skip","اضغط للتخطي":"Tap to skip","ابدأ":"Start","إعادة":"Retry","مسح":"Clear","استيراد":"Import",
"التالية":"Next","السابقة":"Previous","→ السابقة":"← Previous","التالية ←":"Next →","التالي":"Next","السابق":"Previous","🔀 خلط":"🔀 Shuffle",
"بدء الاختبار الان":"Start quiz now","ابدأ الامتحان":"Start exam","ابدأ التحدي":"Start challenge","بدء التحدي":"Start challenge","إلغاء التحدي الحالي":"Cancel current challenge","عرض الترتيب":"View ranking","المتصدرين":"Leaderboard","الاسم":"Name","الدرجة":"Score","الوقت":"Time","الترتيب":"Ranking","ترتيبك: ":"Your rank: ",
"ارسال الحل والتصحيح التلقائي":"Submit and auto-grade","تم تسليم إجاباتك":"Your answers were submitted","انتهت المراجعة":"Review finished","⏱ انتهى الوقت":"⏱ Time is up","⏱ انتهى الوقت وتم تسليم إجاباتك تلقائياً":"⏱ Time is up and your answers were submitted automatically",
"🚩 بلّغ عن خطأ":"🚩 Report an error","⭐ مميز":"⭐ Star","الإجابة الصحيحة: ":"Correct answer: ","إجابتك: ":"Your answer: ","الإجابة النموذجية: ":"Model answer: ","الوقت المستغرق: ":"Time taken: ","✔ إجابة صحيحة":"✔ Correct answer","✖ الإجابة الصحيحة: ":"✖ Correct answer: ",
"اكتب إجابتك هنا...":"Write your answer here...","صح":"True","غلط":"False","صح ✅":"True ✅","غلط ❌":"False ❌","اختيار من متعدد":"Multiple choice","صح وغلط":"True / False","مقالي":"Essay","الأسئلة المقالية لا تدخل في الدرجة.":"Essay questions do not count toward the score.","الأسئلة كلها مقالية، قارن إجاباتك بالنموذجية.":"All questions are essay; compare your answers with the model answers.",
"راجع أخطائي (":"Review my mistakes (","شارك نتيجتك":"Share your result","🃏 راجع بالبطاقات (فلاش كاردز)":"🃏 Review with flashcards","🃏 راجعهم بالبطاقات":"🃏 Review them with flashcards","السؤال (اضغط للقلب)":"Question (tap to flip)",
"🎓 امتحان حقيقي: وقت صارم وبيتسلم تلقائي، ومش بيدخل في الترتيب.":"🎓 Real exam: strict time, auto-submitted, and not counted in the ranking.",
"⚠️ دي محاولة إضافية: تقدر تحل وتراجع الأسئلة، لكن مش هيتم تصحيحها ولا تدخل في الترتيب. التصحيح بيظهر في المحاولة الأولى بس.":"⚠️ This is an extra attempt: you can solve and review the questions, but they won't be graded or ranked. Grading shows on the first attempt only.",
"📝 وضع مراجعة الأخطاء: بتحل الأسئلة اللي غلطت فيها بس، وهتشوف الصح بعد التسليم. مفيش درجة ولا ترتيب.":"📝 Mistake review mode: you only solve the questions you got wrong and see the correct answers after submitting. No score or ranking.",
"دي مش محاولتك الأولى في الاختبار ده، فمفيش تصحيح ولا درجة. تقدر ترجع تراجع الأسئلة بالأعلى.":"This is not your first attempt at this quiz, so there is no grading or score. You can go back and review the questions above.",
"أسئلة عشوائية من كل الاختبارات، وقت صارم (دقيقة لكل سؤال) وبتتسلم تلقائي. مش بيدخل في الترتيب ومحاولاته مفتوحة.":"Random questions from all quizzes, strict time (one minute per question), auto-submitted. Not ranked; attempts are unlimited.",
"لو اخترت عدد أقل، الوقت بيقل بنفس النسبة.":"If you choose fewer questions, the time shrinks proportionally.","عدد الأسئلة":"Number of questions","عدد الأسئلة:":"Number of questions:","اختر الاختبار":"Choose the quiz",
"تقدمك في المادة: ":"Your progress in this subject: ","✅ تمت مذاكرتها":"✅ Studied","علّم كمتذاكرة ✓":"Mark as studied ✓","⭐ مهم للامتحان":"⭐ Important for the exam","🆕 جديد":"🆕 New","تصفح المحتوى ←":"Browse content →","دخول للاختبار ←":"Enter quiz →","فتح المحاضرة ←":"Open lecture →","فتح المحاضرة":"Open lecture","فتح":"Open","مشاهدة":"Watch","مشاهدة مباشرة":"Watch now","معاينة بالموقع":"Preview on site","👁 معاينة":"👁 Preview","⬇ تنزيل":"⬇ Download","⬇ تنزيل PDF":"⬇ Download PDF","▶ تشغيل":"▶ Play",
"تعديل":"Edit","حذف":"Delete","مهم للامتحان":"Important for exam","قدّم":"Move up","أخّر":"Move down","🗑 حذف":"🗑 Delete",
"فيديوهات الشرح (":"Explanation videos (","الملفات والـ PDF (":"Files and PDFs (","الصور المرفقة (":"Attached images (","فيديوهات مرفوعة (":"Uploaded videos (","فيديو الشرح":"Explanation video","فيديوهات مرفوعة":"Uploaded videos",
"لا توجد محتويات مرفقة في هذه المحاضرة.":"No attachments in this lecture.","لا توجد محاضرات مضافة لهذه المادة بعد.":"No lectures have been added to this subject yet.","لا توجد محاضرات مطابقة.":"No matching lectures.","لا توجد مواد مطابقة.":"No matching subjects.","لا توجد اختبارات مطابقة.":"No matching quizzes.","لا يوجد اختبارات مضافة بعد.":"No quizzes added yet.","لا توجد اختبارات بعد.":"No quizzes yet.","مفيش نتائج.":"No results.",
"تعذر عرض الملف":"Could not display the file","جاري التحميل...":"Loading...","جاري التجهيز...":"Preparing...","... جاري التجهيز":"Preparing...","جاري الحساب...":"Calculating...","جاري تجهيز الجدول...":"Preparing the plan...","جاري تحميل الأسامي...":"Loading names...","جاري الحفظ...":"Saving...","جاري التحقق...":"Checking...","جاري التغيير...":"Changing...","جاري التحضير...":"Preparing...","جاري الرفع... لا تغلق الصفحة":"Uploading... don't close the page",
"📝 ملاحظاتي على المحاضرة (بتتحفظ على جهازك)":"📝 My notes on this lecture (saved on your device)","اكتب ملاحظاتك هنا...":"Write your notes here...","لسه ما كتبتش ملاحظات.":"You haven't written any notes yet.","🤍 أضف للمفضلة":"🤍 Add to favorites","❤️ في المفضلة":"❤️ In favorites","مفيش محاضرات في المفضلة.":"No lectures in favorites.","مفيش أسئلة مميزة. اضغط ⭐ على أي سؤال وأنت بتحل.":"No starred questions. Tap ⭐ on any question while solving.","أسئلتي المميزة":"My starred questions",
"🆕 جديد على الموقع":"🆕 New on the site","تمام، شفت كل ده ✓":"Got it, I've seen it all ✓","كمّل ▶":"Resume ▶","كمّل من حيث وقفت":"Continue where you left off",
"مواعيد الامتحانات":"Exam dates","مواعيد الامتحانات (العدّاد التنازلي)":"Exam dates (countdown)","النهاردة!":"Today!","بكرة":"Tomorrow","📌 النهاردة — ":"📌 Today — ","⏰ متأخر عليك (":"⏰ You are behind (","🔁 يوم المراجعة — ":"🔁 Review day — ",
"ربط المواد بالامتحانات":"Link subjects to exams","— اختر المادة —":"— Choose subject —","مسارك:":"Your track:","خلصت ":"Done ","أول امتحان: ":"First exam: ","⚠️ فيه مادة مش مربوطة":"⚠️ A subject is not linked","جاري تجهيز الجدول":"Preparing the plan",
"أول امتحان النهاردة أو بكرة، ركّز على المراجعة. ربنا معاك 🤲":"Your first exam is today or tomorrow, focus on revision. Good luck 🤲","راجع المواد اللي امتحانها أقرب والمحاضرات المهمة والأسئلة اللي غلطت فيها.":"Review the subjects with the nearest exams, the important lectures, and the questions you got wrong.",
"مفيش امتحان قادم بعد النهاردة في المواعيد المسجلة. لما الأدمن يضيف مواعيد جديدة الجدول هيظهر هنا.":"No upcoming exam after today in the registered dates. When the admin adds new dates the plan will show here.",
"استخدمنا جدول امتحانات يناير 2027. الأدمن يقدر يعدل المواعيد من لوحة الأدمن.":"We used the January 2027 exam schedule. The admin can edit the dates from the admin panel.",
"🎓 أوسمتي":"🎓 My badges","🏅 أوسمتي":"🏅 My badges","📊 مستواي":"📊 My level","👤 بياناتي":"👤 My info","🎨 المظهر":"🎨 Appearance","👑 حساب الأدمن":"👑 Admin account","الاسم (بيظهر في الترتيب)":"Name (shown in the ranking)","الاسم (يظهر في الترتيب)":"Name (shown in the ranking)","حفظ الاسم":"Save name","اكتب اسمك":"Enter your name",
"🔑 تغيير كلمة المرور":"🔑 Change password","تغيير كلمة المرور":"Change password","كلمة المرور الحالية":"Current password","كلمة المرور الجديدة (6 أحرف أو أرقام على الأقل)":"New password (at least 6 characters)","تأكيد كلمة المرور الجديدة":"Confirm new password","اختيار الألوان":"Choose colors","اختار لون الموقع":"Choose site color","ألوان الموقع":"Site colors","👁 وضع راحة للعين":"👁 Eye comfort mode","👁 راحة للعين":"👁 Eye comfort",
"📲 تثبيت الموقع كتطبيق":"📲 Install the site as an app","تثبيت التطبيق":"Install app","تثبيت":"Install","مش دلوقتي":"Not now","ثبّت الخلاصة كتطبيق على موبايلك":"Install Al-Khulasa as an app on your phone","يفتح أسرع وبشكل كامل زي أي تطبيق":"Opens faster and full-screen like any app","📋 نسخ رابط الموقع":"📋 Copy site link","اتنسخ الرابط ✅":"Link copied ✅","اتثبت التطبيق ✅":"App installed ✅",
"📲 تثبيت الموقع كتطبيق ":"📲 Install the site as an app",
"على الآيفون التثبيت بيتم يدوي من المتصفح، وبياخد 10 ثواني:":"On iPhone, installing is manual from the browser and takes 10 seconds:","التثبيت على الأندرويد بياخد 10 ثواني:":"Installing on Android takes 10 seconds:",
"لو بتستخدم Chrome على الآيفون: اضغط زرار المشاركة جنب شريط العنوان واختار \"إضافة إلى الشاشة الرئيسية\".":"If you use Chrome on iPhone: tap the share button next to the address bar and choose \"Add to Home Screen\".","لو الخيار مش ظاهر، افتح الموقع من Chrome وجرّب تاني.":"If the option isn't shown, open the site in Chrome and try again.",
"تسجيل الدخول":"Log in","حساب جديد":"New account","دخول للمنصة":"Enter the platform","إنشاء الحساب":"Create account","البريد الإلكتروني":"Email","كلمة المرور":"Password","تأكيد كلمة المرور":"Confirm password","نسيت كلمة المرور؟":"Forgot password?","أنشئ حسابك للدخول إلى المنصة":"Create your account to enter the platform","يرجى تسجيل الدخول للمتابعة إلى المنصة":"Please log in to continue to the platform","عزيزي الطالب":"Dear student",
"الاسم لازم 3 أحرف على الأقل":"Name must be at least 3 characters","اكتب اسمك (3 أحرف على الأقل).":"Enter your name (at least 3 characters).","اكتب بريد إلكتروني صحيح.":"Enter a valid email.","اكتب كلمة المرور.":"Enter the password.","كلمتا المرور غير متطابقتين.":"Passwords do not match.","كلمة المرور لازم تكون 6 أحرف أو أرقام على الأقل.":"Password must be at least 6 characters.","كلمة المرور ضعيفة، اكتب 6 أحرف أو أرقام على الأقل.":"Weak password, use at least 6 characters.","هذا البريد مسجل بالفعل، سجّل الدخول بدلاً من ذلك.":"This email is already registered, log in instead.","لا يوجد حساب بهذا البريد.":"No account with this email.","كلمة المرور غير صحيحة.":"Incorrect password.","صيغة البريد الإلكتروني غير صحيحة.":"Invalid email format.",
"البريد أو كلمة المرور غير صحيحة. اتأكد من الحروف (كبير/صغير) وإن مفيش مسافة، أو اعمل حساب جديد لو لسه ما سجلتش.":"Incorrect email or password. Check letter case and spaces, or create a new account if you haven't registered.","محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.":"Too many attempts, wait a moment and try again.","مشكلة في الاتصال بالإنترنت.":"Internet connection problem.","اكتب بريدك في خانة البريد أولاً ثم اضغط \"نسيت كلمة المرور\".":"Enter your email first, then tap \"Forgot password\".","تم إرسال رابط تغيير كلمة المرور إلى بريدك (راجع الـ Spam كمان).":"A password reset link was sent to your email (check Spam too).",
"تم تغيير كلمة المرور ✅":"Password changed ✅","تم تغيير كلمة المرور بنجاح ✅ استخدم الجديدة في الدخول من دلوقتي.":"Password changed ✅ Use the new one to log in from now on.","كلمة المرور الحالية غلط.":"Current password is wrong.","كلمة المرور الجديدة لازم 6 أحرف أو أرقام على الأقل.":"New password must be at least 6 characters.","كلمة المرور الجديدة لازم تختلف عن الحالية.":"New password must differ from the current one.","تأكيد كلمة المرور مش مطابق.":"Password confirmation doesn't match.","اكتب كلمة المرور الحالية.":"Enter the current password.",
"📧 أكّد بريدك الإلكتروني":"📧 Confirm your email","بعتنا رسالة تأكيد على":"We sent a confirmation message to","إعادة إرسال الرسالة":"Resend message","تم التأكيد":"Confirmed","لسه الإيميل ما اتأكدش. افتح الرسالة واضغط على الرابط الأول.":"Email not confirmed yet. Open the message and tap the link first.","تم إرسال رسالة التأكيد تاني (راجع الـ Spam كمان).":"Confirmation message sent again (check Spam too).",
"⛔ محظور من الموقع":"⛔ Banned from the site","تم حظر حسابك من الموقع. تواصل مع الإدارة لو ده بالغلط.":"Your account was banned from the site. Contact the admin if this is a mistake.","هذا الموقع معطل حالياً":"This site is currently disabled","هذا الموقع تحت التحديث حاليا، فلتنتظر ثواني...":"This site is being updated, please wait a few seconds...","فلتجرب في وقت آخر":"Please try again later",
"أصول":"Basics",
"القرآن أثناء المذاكرة":"Quran while studying","القرآن الكريم":"The Holy Quran","آية قبل ما تبدأ المذاكرة":"A verse before you start studying","ادخل بسم الله":"Enter in the name of God","يمكنك سماع القرآن الكريم بصوت الشيخ ياسر الدوسري أثناء المذاكرة":"You can listen to the Quran by Sheikh Yasser Al-Dosari while studying","بصوت الشيخ ياسر الدوسري":"Recited by Sheikh Yasser Al-Dosari","الصوت بيستهلك من باقة الإنترنت":"Audio uses your internet data","قصص وسيَر":"Stories & biographies","قصص الأنبياء والصحابة والسيرة":"Stories of the prophets, companions and seerah","مساحة هادية للقراءة والتأمل":"A calm space for reading and reflection","🏠 موقع المذاكرة":"🏠 Study site","🏠 العودة لموقع المذاكرة":"🏠 Back to the study site","خروج":"Log out","لسه مفيش محتوى هنا. قريبًا بإذن الله 🌿":"No content here yet. Coming soon 🌿",
"وقت المذاكرة":"Study time","وقت المذاكرة 📚":"Study time 📚","وقت الراحة ☕":"Break time ☕","25 دقيقة مذاكرة ثم 5 دقائق راحة، ويتكرر طول ما الموقع مفتوح.":"25 minutes of study then a 5-minute break, repeating while the site is open.","خلصت 25 دقيقة مذاكرة 👏 خد راحة 5 دقائق":"You finished 25 minutes of study 👏 take a 5-minute break","الراحة خلصت 💪 يلا نكمل مذاكرة":"Break is over 💪 let's keep studying","إيقاف مؤقت":"Pause","العودة للأعلى":"Back to top",
"الدردشة مقفولة حالياً":"Chat is currently closed","🔒 الدردشة مقفولة حالياً. هتتفتح قريب.":"🔒 Chat is currently closed. It will open soon.","🚫 تم منعك من الدردشة.":"🚫 You have been banned from chat.","انت ممنوع من الدردشة":"You are banned from chat","🚫 ممنوع من الدردشة":"🚫 Banned from chat","استنى 5 ثواني بين الرسائل":"Wait 5 seconds between messages","استنى شوية قبل ما تبعت رسالة تانية.":"Wait a bit before sending another message.","رسالتك فيها كلام مش مسموح بيه":"Your message contains disallowed words","ممنوع الروابط وأرقام التليفونات هنا":"Links and phone numbers are not allowed here","اكتب رسالة أطول شوية.":"Write a slightly longer message.","مفيش رسائل لسه. ابدأ أنت الكلام 👋":"No messages yet. Start the conversation 👋","تعذر تحميل الدردشة.":"Could not load chat.","تبلّغ الإدارة عن الرسالة دي؟":"Report this message to admin?","وصل بلاغك للإدارة 🙏":"Your report reached the admin 🙏","وصل بلاغك للأدمن 🙏":"Your report reached the admin 🙏","وصلت رسالتك للإدارة ✅":"Your message reached the admin ✅","اكتب المشكلة في السؤال (مثلاً: الإجابة غلط أو السؤال ناقص):":"Describe the problem with the question (e.g. wrong answer or incomplete question):","اكتب كل امتحان في سطر":"Write each exam on a line",
"الأدمن 👑":"Admin 👑","👑 أدمن":"👑 Admin","👑 دخول الأدمن":"👑 Admin login","طالب":"Student",
"أحمر":"Red","أخضر":"Green","أزرق":"Blue","برتقالي":"Orange","بنفسجي":"Purple","رمادي":"Gray","وردي":"Pink","ناري":"Fiery","ملكي":"Royal","غروب":"Sunset","زمرد":"Emerald","توت":"Berry","روز جولد":"Rose gold","ليلي فضي":"Silver night","كحلي وذهبي":"Navy & gold","أسود وذهبي":"Black & gold","تركواز وبنفسجي":"Turquoise & purple",
"تم تصميم وتطوير هذا الموقع بعناية ليكون سهل الاستخدام وأنيق المظهر لطلاب كلية التجارة.":"This site was carefully designed and developed to be easy to use and elegant for Faculty of Commerce students.","الملخصات والشروحات الموجودة على الموقع من إعداد فريق متخصص لخدمة طلاب الانتظام والانتساب.":"The summaries and explanations on the site are prepared by a specialized team to serve regular and distance students.","للتفوق والامتياز":"For excellence","طريقك المختصر":"Your shortcut","زياد":"Ziad",
"مبادئ":"Principles",
"ممتاز":"Excellent","جيد جداً":"Very good","جيد":"Good","مقبول":"Pass","راسب":"Fail","لم يتم الحل":"Not solved","فارغ":"Empty","(بدون تعليق)":"(no comment)","غير معروف":"Unknown",
"🏅 وسام جديد: ":"🏅 New badge: ","✅ تم حفظ نتيجتك في الترتيب.":"✅ Your result was saved to the ranking.","بدأ التحدي 🏆":"Challenge started 🏆","تعذر حفظ النتيجة في الترتيب.":"Could not save the result to the ranking.","امتحان تدريبي: النتيجة مش بتتسجل في الترتيب.":"Practice exam: the result is not recorded in the ranking.","الاختبار ده اتحذف.":"This quiz was deleted.","الاختبار مش متاح دلوقتي.":"The quiz is not available right now.","المادة مش موجودة.":"Subject not found.","مفيش أسئلة كفاية لسه.":"Not enough questions yet.","مفيش أسئلة للمراجعة.":"No questions to review.","سجّل الدخول الأول.":"Log in first.","جرّب تتحداني على موقع الخلاصة 💪":"Try challenging me on Al-Khulasa 💪","تعالى جرّب وشوف هتجيب كام!":"Come try and see what you get!","لا توجد نتائج لهذا الاختبار بعد. كن أول المتصدرين!":"No results for this quiz yet. Be the first on the leaderboard!","تعذر تحميل الترتيب الآن.":"Could not load the ranking now.","لسه ما حليتش الاختبار ده.":"You haven't solved this quiz yet.","مفيش بلاغات 🎉":"No reports 🎉","حصلت مشكلة":"Something went wrong","تم الحفظ ✅":"Saved ✅","تم ✅":"Done ✅",
"أصعب الأسئلة (أعلى نسبة غلط)":"Hardest questions (highest error rate)","🎯 محتاج مراجعة: ":"🎯 Needs review: ","💪 أقوى اختبار: ":"💪 Strongest quiz: ","لسه مفيش بيانات كفاية (محتاج 3 محاولات على السؤال).":"Not enough data yet (needs 3 attempts per question).",
"اكتب في البحث عشان تضيّق النتائج (ظاهر أول 80).":"Type in the search to narrow the results (showing the first 80).",
"ثانية":"sec","(محاضرة)":"(lecture)","أول امتحان:":"First exam:","أسبوع كامل":"Full week","شهر كامل":"Full month","بداية المذاكرة":"Study start","تصميم الموقع":"Site design","إعداد الملخصات":"Summaries by","محمود & إسراء":"Mahmoud & Esraa","اختر المادة اللي محتاج ملخصاتها":"Choose the subject you need summaries for","اختر المادة اللي محتاج ملخصاتها ":"Choose the subject you need summaries for","الانتظام":"Regular","الانتساب":"Distance","الأسئلة":"Questions","الجدول":"Schedule","أصول المحاسبة":"أصول المحاسبة","منذ ثوانٍ قليلة":"a few seconds ago","منذ فترة":"a while ago","محاضرة":"lecture","محاضرتين":"2 lectures","سؤال":"question","يوم":"day","أيام":"days","دقيقة":"min","ساعة":"h","مذاكرة":"study","راحة":"break","كمان":"more","متتالية":"in a row",
"أيام متتالية":"day streak","أطول سلسلة":"longest streak","اختبار اتحل":"quizzes solved","اختبار":"quiz","بلاغ":"reports","طالب مسجل":"registered students","مادة":"subjects","محاضرة ذاكرتها":"lectures studied","مرات ممتاز":"excellent scores","نتيجة محفوظة":"saved results","متوسط الدرجات":"average score",
"ذاكرت 5 محاضرات":"Studied 5 lectures","ذاكرت 20 محاضرة":"Studied 20 lectures","حل أول اختبار":"Solved first quiz","حل 5 اختبارات":"Solved 5 quizzes","درجة 90% أو أكتر":"Score 90% or more","3 مرات ممتاز":"3 excellent scores","3 أيام متتالية":"3-day streak","7 أيام متتالية":"7-day streak","30 يوم متتالي":"30-day streak","نجم الامتياز":"Excellence star","مجتهد":"Hard worker","مذاكر شاطر":"Diligent student","أول اختبار":"First quiz"
  };
  var PRE = [
    ['السؤال رقم ', 'Question no. '], ['سؤال ', 'Question '], ['سـ ', 'Q'], ['صح ', 'Correct '], ['— غلط ', '— Wrong '], ['جبت ', 'You got '], ['تمت الإضافة ', 'Added '], ['منذ ', ''], ['باقي ', 'Remaining '], ['اليوم ', 'Day '], ['يوم ', ''], ['خلصت ', 'Done ']
  ];
  var UNIT = [[/(\d+)\s*أيام/g, '$1 days'], [/(\d+)\s*يوم/g, '$1 days'], [/(\d+)\s*دقيقة/g, '$1 min'], [/(\d+)\s*ساعة/g, '$1 h'], [/(\d+)\s*محاضرات/g, '$1 lectures'], [/(\d+)\s*محاضرة/g, '$1 lectures'], [/(\d+)\s*سؤال/g, '$1 questions'], [/(\d+)\s*من\s*(\d+)/g, '$1 of $2'], [/\s+من\s+(?=\d)/g, ' of ']];
  var AR = /[؀-ۿ]/;
  var keys = Object.keys(D).filter(function (k) { k = k.trim(); return k.length >= 8 || (k.length >= 5 && k.indexOf(' ') > 0); }).sort(function (a, b) { return b.length - a.length; });
  var memo = {};
  function tr(s) {
    if (typeof s !== 'string' || !AR.test(s)) return s;
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    var core = s.trim().replace(/\s+/g, ' ');
    if (memo[core] !== undefined) return lead + memo[core] + trail;
    var out;
    if (D[core] !== undefined) out = D[core];
    else {
      out = core;
      // "منذ N دقيقة" style
      var m = core.match(/^منذ (\d+) (دقيقة|ساعة|يوم)$/);
      if (m) out = m[1] + (m[2] === 'دقيقة' ? ' min' : m[2] === 'ساعة' ? ' h' : ' d') + ' ago';
      else {
        for (var i = 0; i < keys.length; i++) { if (out.indexOf(keys[i]) !== -1) out = out.split(keys[i]).join(D[keys[i]]); }
        for (var j = 0; j < PRE.length; j++) { if (out.indexOf(PRE[j][0]) === 0) out = PRE[j][1] + out.slice(PRE[j][0].length); }
        out = out.replace(/منذ (\d+) (دقيقة|ساعة|يوم)/g, function (_, n, u) { return n + (u === 'دقيقة' ? ' min' : u === 'ساعة' ? ' h' : ' d') + ' ago'; });
        out = out.replace(/\(باقي (\d+) (?:يوم|أيام)\)/g, '($1 days left)').replace(/متتالية/g, 'in a row').replace(/الخطة بتغطي الأيام من/g, 'The plan covers days from').replace(/ لحد /g, ' to ');
        UNIT.forEach(function (u) { out = out.replace(u[0], u[1]); });
        out = out.replace(/\(\s*(\d+)\s+lectures\s*\)/g, '($1 lectures)');
      }
    }
    out = out.replace(/\b1 days\b/g, '1 day').replace(/\b1 lectures\b/g, '1 lecture').replace(/\b1 questions\b/g, '1 question');
    memo[core] = out;
    return lead + out + trail;
  }
  window.khTr = tr;
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  function skipEl(el) {
    for (; el && el.nodeType === 1; el = el.parentElement) {
      if (SKIP[el.tagName] || el.isContentEditable || (el.classList && (el.classList.contains('no-tr') || el.classList.contains('chat-msg-text') || el.classList.contains('verse-text')))) return true;
    }
    return false;
  }
  var ATTRS = ['placeholder', 'title', 'data-ph', 'aria-label', 'alt'];
  function walk(n) {
    if (n.nodeType === 3) { if (AR.test(n.nodeValue) && !skipEl(n.parentElement)) { var v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } return; }
    if (n.nodeType !== 1 || SKIP[n.tagName]) return;
    for (var i = 0; i < ATTRS.length; i++) { var a = n.getAttribute(ATTRS[i]); if (a && AR.test(a)) n.setAttribute(ATTRS[i], tr(a)); }
    for (var c = n.firstChild; c; c = c.nextSibling) walk(c);
  }
  function start() {
    document.body.classList.add('lang-en');
    walk(document.body);
    document.title = tr(document.title);
    new MutationObserver(function (ms) {
      ms.forEach(function (m) {
        if (m.type === 'characterData') walk(m.target);
        else if (m.type === 'attributes') { var a = m.target.getAttribute(m.attributeName); if (a && AR.test(a)) m.target.setAttribute(m.attributeName, tr(a)); }
        else m.addedNodes.forEach(walk);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  var oa = window.alert, oc = window.confirm, op = window.prompt;
  window.alert = function (m) { return oa.call(window, tr(String(m))); };
  window.confirm = function (m) { return oc.call(window, tr(String(m))); };
  window.prompt = function (m, d) { return op.call(window, tr(String(m)), d); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
