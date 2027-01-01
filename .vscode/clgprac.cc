
#include <iostream>
using namespace std;

int main()
{
    float m1, m2, m3, m4, m5;
    float total ;
    float average;
    float percentage;

    cout << "Enter marks of subject:";
    cin >> m1 ;
    cout << "Enter marks of subject:";
    cin >> m2;
    cout << "Enter marks of subject:";
    cin >> m3;
    cout << "Enter marks of subject:";
    cin >> m4;
    cout << "Enter marks of subject:";
    cin >> m5;

    
    total = m1 + m2 + m3 + m4 + m5;
    average = total / 5;
    percentage = (total / 500) * 100;

    cout << "Total = " << total << endl;
    cout << "Average = " << average << endl;
    cout << "Percentage = " << percentage << "%";

    return 0;
}
