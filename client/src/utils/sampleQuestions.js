export const C_TUTORIAL_PRESETS = [
  {
    label: 'MCQ (Day 5): do-while vs. while Loop',
    type: 'mcq',
    title: 'Which loop is guaranteed to execute its body at least once even if the condition is false?',
    codeSnippet: '',
    options: ['for loop', 'while loop', 'do-while loop', 'switch block'],
    correctIndex: 2,
    explanation: 'A do-while loop checks its condition at the end (exit-controlled), so the body always runs at least once.',
  },
  {
    label: 'MCQ (Day 7): Scope vs. Lifetime (static)',
    type: 'mcq',
    title: 'What is the main behavior of a static local variable inside a function?',
    codeSnippet: '',
    options: [
      'It is visible everywhere in the program like a global variable',
      'It keeps its value between function calls while staying local to that function',
      'It is stored in a CPU register and cannot be modified',
      'It is destroyed every time the closing brace is reached',
    ],
    correctIndex: 1,
    explanation: 'static local variables have local scope (only that function sees them) and permanent lifetime (they remember their value across calls).',
  },
  {
    label: 'MCQ (Day 7): Storage Classes & Address Operator',
    type: 'mcq',
    title: 'Which storage class variable cannot have its memory address taken with the & operator?',
    codeSnippet: '',
    options: ['auto', 'static', 'extern', 'register'],
    correctIndex: 3,
    explanation: 'A register variable may be stored in a CPU register rather than RAM, so taking its address with & is not allowed.',
  },
  {
    label: 'MCQ (Day 10): What Defines a String in C',
    type: 'mcq',
    title: 'What special character marks the end of every valid string in C?',
    codeSnippet: '',
    options: ['Newline character (\\n)', 'Space character', 'Null character (\\0)', 'End-of-file marker (EOF)'],
    correctIndex: 2,
    explanation: 'In C, a string is a char array terminated by the null character \\0 so functions like printf and strlen know where it stops.',
  },
  {
    label: 'MCQ (Day 11): Size of Different Pointer Types',
    type: 'mcq',
    title: 'On a 64-bit computer, how do the sizes of a char pointer, int pointer, and double pointer compare?',
    codeSnippet: '',
    options: [
      'char pointer is 1 byte, int pointer is 4 bytes, double pointer is 8 bytes',
      'All three are the same size (8 bytes) because each stores a memory address',
      'double pointer is always twice as large as int pointer',
      'Pointers do not have a size measurable by sizeof',
    ],
    correctIndex: 1,
    explanation: 'Every pointer stores a RAM address, so on a 64-bit system all pointer types occupy 8 bytes.',
  },
  {
    label: 'MCQ (Day 13): malloc vs. calloc',
    type: 'mcq',
    title: 'What is the key difference between memory allocated by malloc() and calloc()?',
    codeSnippet: '',
    options: [
      'malloc() allocates on the Stack; calloc() allocates on the Heap',
      'calloc() initializes all allocated bytes to zero, while malloc() leaves garbage values',
      'malloc() automatically frees memory at the end of a function; calloc() does not',
      'calloc() cannot be resized later with realloc()',
    ],
    correctIndex: 1,
    explanation: 'Both allocate on the Heap, but calloc() zero-initializes the block whereas malloc() leaves existing garbage data.',
  },
  {
    label: 'Code (Day 11–13): Fix getMinMax Using Pointers',
    type: 'code',
    title: 'Complete getMinMax() Using Pointers',
    prompt:
      'Complete getMinMax(const int *arr, int n, int *minOut, int *maxOut) using pointer arithmetic *(arr + i) so it writes the minimum and maximum values back to main().',
    sampleInput: '5\n14 3 27 8 19',
    expectedOutput: 'Min = 3, Max = 27',
    starterCode: `#include <stdio.h>

void getMinMax(const int *arr, int n, int *minOut, int *maxOut) {
    // TODO: Initialize *minOut and *maxOut, then scan *(arr + i)
}

int main(void) {
    int n;
    scanf("%d", &n);
    int arr[100];
    for (int i = 0; i < n; i++) scanf("%d", &arr[i]);

    int low = 0, high = 0;
    getMinMax(arr, n, &low, &high);
    printf("Min = %d, Max = %d\\n", low, high);
    return 0;
}
`,
    solutionCode: `#include <stdio.h>

void getMinMax(const int *arr, int n, int *minOut, int *maxOut) {
    *minOut = *arr;
    *maxOut = *arr;
    for (int i = 1; i < n; i++) {
        int val = *(arr + i);
        if (val < *minOut) *minOut = val;
        if (val > *maxOut) *maxOut = val;
    }
}

int main(void) {
    int n;
    scanf("%d", &n);
    int arr[100];
    for (int i = 0; i < n; i++) scanf("%d", &arr[i]);

    int low = 0, high = 0;
    getMinMax(arr, n, &low, &high);
    printf("Min = %d, Max = %d\\n", low, high);
    return 0;
}
`,
  },
  {
    label: 'Code (Day 13): 2D Matrix Row Sums via Row Pointer',
    type: 'code',
    title: '2D Matrix Row Sums via int (*mat)[3]',
    prompt:
      'Complete printRowSums(int (*mat)[3], int rows) using *(*(mat + r) + c) to print each row sum in the format "Row r: sum".',
    sampleInput: '1 2 3\n4 5 6',
    expectedOutput: 'Row 0: 6\nRow 1: 15',
    starterCode: `#include <stdio.h>

void printRowSums(int (*mat)[3], int rows) {
    // TODO: Sum each row using *(*(mat + r) + c) and print "Row %d: %d\\n"
}

int main(void) {
    int grid[2][3];
    for (int r = 0; r < 2; r++)
        for (int c = 0; c < 3; c++)
            scanf("%d", &grid[r][c]);

    printRowSums(grid, 2);
    return 0;
}
`,
    solutionCode: `#include <stdio.h>

void printRowSums(int (*mat)[3], int rows) {
    for (int r = 0; r < rows; r++) {
        int sum = 0;
        for (int c = 0; c < 3; c++) {
            sum += *(*(mat + r) + c);
        }
        printf("Row %d: %d\\n", r, sum);
    }
}

int main(void) {
    int grid[2][3];
    for (int r = 0; r < 2; r++)
        for (int c = 0; c < 3; c++)
            scanf("%d", &grid[r][c]);

    printRowSums(grid, 2);
    return 0;
}
`,
  },
  {
    label: 'Code (Day 10): Palindrome & Vowel Counter',
    type: 'code',
    title: 'Word Palindrome & Vowel Counter',
    prompt:
      'Read one word (no spaces) using scanf("%s", word). Count its vowels (a, e, i, o, u, case-insensitive) and print whether it is "Palindrome" or "Not Palindrome".',
    sampleInput: 'Level',
    expectedOutput: 'Vowels = 2\nPalindrome',
    starterCode: `#include <stdio.h>
#include <string.h>
#include <ctype.h>

int main(void) {
    char word[100];
    scanf("%s", word);

    // TODO: Count vowels and check palindrome using two indices
    return 0;
}
`,
    solutionCode: `#include <stdio.h>
#include <string.h>
#include <ctype.h>

int main(void) {
    char word[100];
    scanf("%s", word);

    int len = (int)strlen(word);
    int vowels = 0, isPal = 1;
    for (int i = 0; i < len; i++) {
        char ch = (char)tolower((unsigned char)word[i]);
        if (ch == 'a' || ch == 'e' || ch == 'i' || ch == 'o' || ch == 'u') vowels++;
    }
    for (int l = 0, r = len - 1; l < r; l++, r--) {
        if (tolower((unsigned char)word[l]) != tolower((unsigned char)word[r])) {
            isPal = 0;
            break;
        }
    }
    printf("Vowels = %d\\n%s\\n", vowels, isPal ? "Palindrome" : "Not Palindrome");
    return 0;
}
`,
  },
];
