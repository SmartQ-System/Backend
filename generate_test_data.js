const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const generateFile = (count, filename) => {
    const data = [];
    for (let i = 1; i <= count; i++) {
        data.push({
            'رقم السؤال': i,
            'نص السؤال': `سؤال تجريبي رقم ${i} - ما هو ناتج 1+1؟`,
            'الإجابة الصحيحة': '2',
            'الاختيار الثاني': '3',
            'الاختيار الثالث': '4',
            'الاختيار الرابع': '5',
            'التصنيف': 'عام',
            'المستوى': i % 3 === 0 ? 'صعب' : (i % 2 === 0 ? 'متوسط' : 'سهل')
        });
    }

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    fs.writeFileSync(filename, buffer);
    console.log(`Generated ${filename} with ${count} questions.`);
};

// Generate files
generateFile(20, 'questions_20.xlsx');
generateFile(30, 'questions_30.xlsx');
generateFile(1000, 'questions_1000.xlsx');
